# Terraform

<div align="center">

[Home](../README.md) · [Client](../client/README.md) · [Server](../server/README.md) · [Data service](../data-service/README.md) · [Deploy](../deploy/README.md) · **Terraform** · [Setup & fixes](../SETUP.md)

</div>

---

`terraform/aws-enviroment` sets up:

- **Server** (`modules/server`): the `EC2_Chess_DynamoDB` IAM role and
  instance profile (made in the console, imported below). Since #250 the role
  has no DynamoDB permissions: the chess server calls the data service, and
  only the data service's role can use the tables. The role and profile stay
  attached, so nothing changes on the instance. The module also makes the Route 53 `A` records for `chess` and `engine` pointing at the instance's Elastic IP
  (`server_ip` in `locals.tf`). The `engine` record was made in the console;
  `allow_overwrite` lets Terraform take it over.
- **Assets** (`modules/cloudfront`): ACM certificate for
  `assets.chess.aws-prac-route53.com` (us-east-1, as CloudFront requires),
  validated through a Route 53 DNS record, a CloudFront distribution in front
  of the `aws-prac-chess-s3` bucket's website endpoint (HTTP → HTTPS redirect,
  TLS 1.2+ only, `GET`/`HEAD`/`OPTIONS` only, the managed `CachingOptimized`
  cache policy and the module's own `assets` response headers policy (security headers, CORS, and `Cross-Origin-Resource-Policy: cross-origin`, which the analysis page needs when `ANALYSIS_ISOLATED` is on), and the Route 53
  alias record. The pages aren't on CloudFront (the chess server sends them,
  uncached). `deploy/upload-assets.sh` uploads `images/` and `audio/` to the
  bucket's root with a one-day `Cache-Control` and then clears CloudFront's copies
  (see `client/README.md`).
- **DynamoDB** (`modules/dynamodb`, us-west-2, next to the instance; moved from
  us-east-1, see [Moving the tables](#moving-the-tables-to-us-west-2)): `chess_db` (key `game_id`,
  TTL on `expireAt`: open games and guests' finished games are deleted 25 days
  after the last move, signed-in players' finished games are kept), `user_db` (key
  `user_id`), `report_db` (chat and player reports, TTL 90 days) and `puzzle_db`
  ([Puzzle table](#puzzle-table)). All four are on-demand (`PAY_PER_REQUEST`, #361), so there's no fixed read or
  write budget to run out of, but nothing caps the bill: the rate limits in
  `server/middleware/rateLimit.js` and the [spend budget](#monitoring) stand in for that.
  All four have point-in-time recovery on, so any of them can be put back
  the way it was at any second in the last 35 days
  ([Restoring a table](#restoring-a-table)).
- **Monitoring** (`modules/monitoring`, us-west-2 and us-east-1): the uptime check,
  the chess server's log group, the alarms and the emails they send, and the DynamoDB spend budget ([Monitoring](#monitoring)).
- **Data service** (`modules/data_service`, us-west-2): the private instance the
  data service runs on (#245), in its own subnet next to `Chess-Stockfish`
  (`usw2-az2`, `us-west-2a` in this account), with no public IP and no route
  to the internet. A free DynamoDB gateway endpoint on its route table is its
  only way out, limited to the four tables. Its security group lets in only
  `Chess-Stockfish`'s group, on 8090 and SSH. Its role, `EC2_Chess_DataService`,
  is the only one allowed to use the tables: `GetItem`, `PutItem`, `UpdateItem`,
  `BatchGetItem` and `DeleteItem` on the four tables, `Query` on the
  `username-search` (#120), `rating-board`, `live-games` and `due-games` indexes
  and on `puzzle_db`, and `Scan` on `report_db`, only through that endpoint
  (`aws:SourceVpce`), so its keys don't work anywhere else. Usernames are saved
  with `TransactWriteItems`, which has no IAM action of its own: each write in it
  is checked as the `PutItem`, `UpdateItem` or `DeleteItem` it is
  ([Using IAM with DynamoDB transactions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis-iam.html))
  ([Data service instance](#data-service-instance)).

```bash
cd terraform/aws-enviroment
terraform init
terraform plan
terraform apply
```

Run `terraform init` again whenever a module is added. The apply prints
`instance_profile_name` (`EC2_Chess_DynamoDB`), which you pick when launching
the instance.

The Route 53 hosted zone for `aws-prac-route53.com`, the S3 bucket
(`aws-prac-chess-s3`, us-west-2) and the Elastic IP must already exist. Names
and the IP are set in `terraform/aws-enviroment/locals.tf`.

The IAM role was created in the AWS console before it was added to Terraform.
Import each part that isn't in the state yet (`terraform state list` shows
what is) before the next `apply`; otherwise `apply` fails with
`EntityAlreadyExists`. Importing one that's already there only fails with
"Resource already managed by Terraform":

```bash
terraform import module.server_module.aws_iam_role.server_role EC2_Chess_DynamoDB
terraform import module.server_module.aws_iam_instance_profile.server_profile EC2_Chess_DynamoDB
```

The DynamoDB tables are made by Terraform
([Moving the tables](#moving-the-tables-to-us-west-2)). All four have
`prevent_destroy` set, so Terraform refuses any plan that would delete or
replace them, and `deletion_protection_enabled`, so AWS refuses `delete-table`
from anywhere until it is turned off.

### Restoring a table

`prevent_destroy` only stops Terraform. A bad deploy or a mistaken script can
still delete or overwrite items, and point-in-time recovery is how you get
them back. A restore always makes a new table, so you restore into a new name,
then copy that back under the old name. The server, the tests and Terraform
all keep using `chess_db` and `user_db`.

These steps are for `chess_db`. For `user_db`, swap the names. If both tables
were hit, restore both to the same time, so the players' game lists match the
games.

1. On the instance, stop the server so nothing writes while you work:

   ```bash
   sudo systemctl stop chess
   ```

2. From your Mac, restore into a new table. Pick a time from before the
   mistake, in UTC:

   ```bash
   aws dynamodb restore-table-to-point-in-time --region us-west-2 \
     --source-table-name chess_db --target-table-name chess_db_restore \
     --restore-date-time 2026-10-25T18:00:00Z
   aws dynamodb wait table-exists --region us-west-2 --table-name chess_db_restore
   ```

   Restoring can take a while. If the `wait` gives up, run it again. Then check
   the items in the console (**DynamoDB → Tables → chess_db_restore → Explore
   table items**).

3. Back up the restored table. Note the `BackupArn` it prints, and wait until
   `describe-backup` shows `AVAILABLE`:

   ```bash
   aws dynamodb create-backup --region us-west-2 --table-name chess_db_restore --backup-name chess_db_restore
   aws dynamodb describe-backup --region us-west-2 --backup-arn <BackupArn> --query BackupDescription.BackupDetails.BackupStatus
   ```

4. Delete the original table. Deletion protection has to come off first. With
   point-in-time recovery on, DynamoDB keeps a system backup of the table for
   35 days, so this can still be undone:

   ```bash
   aws dynamodb update-table --region us-west-2 --table-name chess_db --no-deletion-protection-enabled
   aws dynamodb delete-table --region us-west-2 --table-name chess_db
   aws dynamodb wait table-not-exists --region us-west-2 --table-name chess_db
   ```

5. Restore the backup under the original name:

   ```bash
   aws dynamodb restore-table-from-backup --region us-west-2 --target-table-name chess_db --backup-arn <BackupArn>
   aws dynamodb wait table-exists --region us-west-2 --table-name chess_db
   ```

6. Run `terraform apply` in `terraform/aws-enviroment`. A restore doesn't copy
   the TTL or point-in-time recovery settings, so the plan shows both being
   turned back on, along with deletion protection if the restore dropped it. The table's ARN doesn't change, so the IAM policy still
   covers it.

7. Start the server, then delete the copy and the backup. If `delete-table`
   is refused, the copy kept deletion protection: turn it off with the
   `update-table` line from step 4, on `chess_db_restore`.

   ```bash
   sudo systemctl start chess
   aws dynamodb delete-table --region us-west-2 --table-name chess_db_restore
   aws dynamodb delete-backup --region us-west-2 --backup-arn <BackupArn>
   ```

### Username search index

`user_db`'s `username-search` index (#120) only holds `username#<name>` items that
have `search_group` and `search_name`. To add it to live tables, in this order:
`terraform apply` and wait until the index is `ACTIVE`, then with admin credentials
run `node scripts/backfillUsernameSearch.js` in `data-service/` so names claimed
earlier are found (safe to run again), then deploy the code.

### Rating board index

`user_db`'s `rating-board` index (#69, the leaderboard) only holds rows with
`board = "rating"`, written once a player has 10 rated games; it projects
`username` and `rated_games`, never an email. To add it to live tables, in this
order: `terraform apply` and wait until the index is `ACTIVE`, then with admin
credentials run `node scripts/backfillRecords.js` in `data-service/` (it adds
to each player's win / loss / draw totals the finished games on their
`closed_games` list that are still in `chess_db`, and sets `board` for 10+ rated
games; AI games the TTL already deleted are gone and not counted, and a finished
game left on `open_games` is not counted), then deploy the data service and
server straight away. If the run fails part way, run it again until it finishes
before deploying: players already done are marked `record_backfilled` and
skipped. Games that end between the backfill and the deploy are missed. Never run
the backfill after the deploy: those games, and every game of a player who
signed up since the first run (their row has no `record_backfilled` mark), are
already counted as they ended and would be counted twice.

### Live games index

`chess_db`'s `live-games` index (#106, the Live Games page) only holds games with
`live = "friend"`: a friend chess game that can be watched gets it, with
`live_at`, on every saved move and loses both when it ends. It projects the two
names, `game_board` and the clock and deadline fields the page uses to leave out a game
that has run out of time (`move_deadline`, `turn_started_at`, `white_ms`, `black_ms`,
`abort_at`), never a player id. The list must match `LIVE_FIELDS` in
`data-service/db/db.watch.js`. To add it to the live table, or to change what it projects,
run `terraform apply` and wait until it finishes with the index `ACTIVE` again, then
deploy the data service. Deploying first makes the data service ask the index for
fields it doesn't have yet. There is nothing to backfill, and a rebuilt index fills
from the table. Until it is `ACTIVE` the Live Games page only says it couldn't load.

### Due games index

`due-games` on `chess_db` (hash `due`, always `"friend"`; range `warn_at`, epoch seconds; keys only) holds the open friend games with a move deadline whose warning hasn't gone out. The data service sets both attributes with every move and removes them when the game ends or the warning is claimed. `terraform apply` and wait until the index is `ACTIVE`, then deploy the data service.

### Puzzle table

`puzzle_db` (#134, hash `pk`, range `sk`, both strings; on demand, point-in-time recovery, no index, TTL on `expires_at`) holds four kinds of item: a puzzle (`p#<id>` / `p`), a band pointer for picking a puzzle in a rating range (`b#<band>` or `b#<band>#<theme>` / 8 hex characters), a gauntlet attempt, a puzzle a player met (`u#<user_id>` / `a#<puzzle id>`), and a gauntlet card (`u#<user_id>` / `g#<ms>#<8 hex>`, with `expires_at` 21 days after it ended unless saved). Turning on the TTL is an in-place change to the table: apply it before deploying the data service, which writes `expires_at`. It has `prevent_destroy` because it holds players' attempts and cards. The data service gets Get, Put, Update, BatchGet and Delete on it (through `table_arns`) and Query, through its role and its DynamoDB endpoint. `terraform plan` must show the table and its `chess-dynamodb-throttled-puzzle_db` alarm created, the endpoint policy (`aws_vpc_endpoint.dynamodb`) and the role policy (`aws_iam_role_policy.dynamodb`) changed in place, the two older throttle alarms changed in place (they now count `Query` too), and nothing replaced or destroyed. After the apply, with admin credentials and from your own machine (not the data service instance: its endpoint policy has no `BatchWriteItem`), run the import in `data-service/` (`node scripts/importPuzzles.js <path to lichess_db_puzzle.csv>`, its top comment says where to get the file), then deploy.

### Email

`modules/server` makes the SES identity for the site's domain in us-east-1, its three DKIM records, a `_dmarc` TXT record (`p=none`) and the server role's `ses:SendEmail` on that identity only. After `apply`, wait for the identity to show Verified in the SES console. A new account is in the SES sandbox: it can only send to verified addresses. Ask to leave it in the console (SES -> Account dashboard -> Request production access), saying the mail is opt-in game notifications with an unsubscribe link. If the zone already has a `_dmarc` record for the site's domain, import it or remove the resource before `apply`.

### Moving the tables to us-west-2

Done in October 2026 (#246): Terraform made new, empty tables in us-west-2, next
to `Chess-Stockfish`, after `terraform state rm` of the us-east-1 ones. Games,
settings, ratings and usernames started over; Auth0 accounts didn't change.
Delete the old us-east-1 tables once nothing is needed from them
(`aws dynamodb delete-table --region us-east-1 --table-name chess_db`, then `user_db`).

### Data service instance

`modules/data_service` makes the data service's instance and network (#246).
The values (`Chess-Stockfish`'s security group, its zone, the key pair, the
subnet range and the fixed private IP `<data-service-ip>`) are in `locals.tf`.

The tables must be in us-west-2: a gateway endpoint only reaches its own region.

1. Check that `172.31.64.0/28` is free in the default VPC (its default
   subnets are the `/20`s from `172.31.0.0`), then apply:

   ```bash
   aws ec2 describe-subnets --region us-west-2 --query 'Subnets[].CidrBlock'
   cd terraform/aws-enviroment
   terraform init    # a new module
   terraform plan
   terraform apply
   ```

   The plan should only add things: the subnet, its route table, the
   endpoint, `data_service_sg` and its rules, the role and the instance. It
   prints `data_service_private_ip`.

2. SSH in through `Chess-Stockfish`. The key goes in your agent, so both hops
   can use it:

   ```bash
   ssh-add ~/path/to/key.pem
   ssh -J ubuntu@<chess-ip> ubuntu@<data-service-ip>
   ```

3. Check that only `Chess-Stockfish` reaches port 8090. Until the data service
   is deployed ([step 10](../deploy/README.md#10-the-data-service)), use a stand-in on the instance:

   ```bash
   python3 -m http.server 8090              # on the data service instance
   curl -s -o /dev/null -w "%{http_code}\n" http://<data-service-ip>:8090/   # on Chess-Stockfish: 200
   ```

   From your Mac the address can't be reached at all: it's private and the
   instance has no public IP.

4. Check DynamoDB through the endpoint. Install the AWS CLI during an upkeep
   window (below), then with the window closed:

   ```bash
   aws dynamodb get-item --region us-west-2 --table-name user_db --key '{"user_id":{"S":"none"}}'
   ```

   It answers `{}` (no such row) through the endpoint, with no internet.
   `terraform plan` should now show no changes.

**Upkeep windows.** The instance has no internet, so installing or updating
anything (apt, Node, `npm ci`) needs a short window:

```bash
terraform apply -var maintenance=true   # a NAT gateway & a 0.0.0.0/0 route, plus HTTP/HTTPS out
# ... sudo apt update && sudo apt upgrade, installs, npm ci ...
terraform apply                         # removes them again
```

**Costs:** about $7.60 a month for the `t3.micro`, plus about $0.65 for its
8 GB gp3 disk. The DynamoDB endpoint is free. An upkeep window costs about
5 cents an hour (the NAT gateway and its public IP), plus 4.5 cents per GB
downloaded.

## State

The state is kept in the `aws-prac-chess-tfstate` bucket (us-west-2), set in
the `backend "s3"` block in `aws-enviroment/main.tf`, so it no longer lives on
one machine. The bucket is versioned: an earlier state can be brought back
from the bucket's version list. `use_lockfile` writes a `.tflock` object next
to the state while a plan or apply runs, so two can't run at once. It needs
Terraform 1.11 or newer. `.terraform.lock.hcl` is committed, so everyone gets
the same provider build.

The state holds resource ids and settings and must stay out of Git
(`*.tfstate` is ignored). The bucket isn't made by Terraform, since Terraform
needs it before it can start. Making it and moving a local state into it is
done once:

```bash
brew update && brew upgrade hashicorp/tap/terraform

aws s3api create-bucket --bucket aws-prac-chess-tfstate --region us-west-2 \
  --create-bucket-configuration LocationConstraint=us-west-2
aws s3api put-public-access-block --bucket aws-prac-chess-tfstate \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-versioning --bucket aws-prac-chess-tfstate \
  --versioning-configuration Status=Enabled

cd terraform/aws-enviroment
cp terraform.tfstate ~/terraform.tfstate.before-s3   # A COPY, UNTIL THE PLAN BELOW IS CLEAN
terraform init -migrate-state                        # ANSWER yes TO COPY THE STATE TO S3
terraform plan                                       # MUST SAY No changes
```

After a clean plan, delete the local `terraform.tfstate` and
`terraform.tfstate.backup`. Once a newer Terraform has written the state,
1.4.6 can no longer read it.

## Monitoring

Alerts go to `alert_email`. Set it in `terraform/aws-enviroment/terraform.auto.tfvars`, which Git
ignores so the address stays out of the repo. `terraform apply` picks it up on its own:

```hcl
alert_email = "you@example.com"
```

Each `apply` that makes the subscriptions sends two emails, one per region. Click the link in both,
or nothing is delivered. Route 53's metrics only exist in us-east-1, so the uptime alarm and its topic are there.
The rest is in us-west-2. The module also adds a policy to `EC2_Chess_DynamoDB` that only allows
writing to the `/chess/server` log group. Installing the agent is in
[deploy/README.md → 12. Monitoring](../deploy/README.md#12-monitoring).

Every alarm emails when it fires and again when it clears:

- `chess-site-down`: `GET /api/health` is failing, about 3 minutes after it starts.
- `chess-stockfish-failed`: a `STOCKFISH FAILED` line in 5 minutes.
- `chess-server-5xx`: 5 or more 5xx answers in 5 minutes. Not 1, because a deploy's restart can cause a few.
- `chess-dynamodb-throttled-chess_db`, `-user_db` and `-puzzle_db`: any throttled request in 5 minutes.

The two log alarms stay quiet if the agent stops, because no lines looks the same as no errors.
`chess-site-down` doesn't depend on the agent.

`chess-dynamodb-spend` is an AWS budget on the tables' cost, not an alarm: $5 a month (`dynamodb_monthly_budget`
in `modules/monitoring`) across the account's DynamoDB in every region. It emails `alert_email` directly, with no link to
click, when the month's actual cost passes 80% or its forecast passes 100%. AWS updates the costs a few times a
day, so the email can come hours after a spike, there's no email when it clears, and it doesn't stop the spending.

## Layout

```text
terraform/
  aws-enviroment/            Root module: bucket, domain names, table names, the server's Elastic IP, the state backend
  modules/server/            IAM role + instance profile, chess + engine DNS records
  modules/cloudfront/        Assets: ACM cert, DNS validation, CloudFront, Route 53 alias
  modules/dynamodb/          Chess (games), user, report and puzzle tables
  modules/monitoring/        The uptime check, the chess server's log group, the alarms and their emails, the DynamoDB budget
  modules/data_service/      The data service's private subnet, DynamoDB endpoint, security group, role and instance, and the upkeep NAT
```

---

<div align="center">

[Home](../README.md) · [Client](../client/README.md) · [Server](../server/README.md) · [Data service](../data-service/README.md) · [Deploy](../deploy/README.md) · **Terraform** · [Setup & fixes](../SETUP.md)

</div>
