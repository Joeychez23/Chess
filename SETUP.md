# Setup and fixes

Commands for deploying the live site and fixing what goes wrong. Each command says which machine it runs on. The full walkthrough is in [deploy/README.md](deploy/README.md), and the key rules are in [SECURITY.md → Session keys](SECURITY.md#session-keys).

**Never paste a `.env`'s values into a chat, an issue or a PR.** To check one, list only the names (see [Check a `.env` without showing it](#check-a-env-without-showing-it)).

## The machines

| Name | Where | Prompt | Runs |
|---|---|---|---|
| **Your Mac** | your laptop | — | the repo, Terraform |
| **Chess-Stockfish** | public, `<chess-ip>` | `ubuntu@ip-<chess-private-ip>` | nginx, `chess` (the chess server), the engine |
| **Data service** | private, `<data-service-ip>` | `ubuntu@ip-<data-service-ip>` | `data-service`, the only access to DynamoDB |

Run `hostname` when you're not sure which one you're on. Fill in the placeholders: `<chess-ip>` is Chess-Stockfish's public IP (EC2 console), `<data-service-ip>` is the data service's private IP (`terraform output data_service_private_ip` in `terraform/aws-enviroment`). In the prompts, the IP is written with dashes.

### Log in

**On your Mac:** load your key, so the jump and `ssh -A` work (use your key file's path)
```bash
ssh-add ~/.ssh/key-10-14-26.pem
```

**On your Mac:** Chess-Stockfish, with your key forwarded (so it can reach the data service)
```bash
ssh -A ubuntu@<chess-ip>
```

**On your Mac:** the data service, through Chess-Stockfish
```bash
ssh -J ubuntu@<chess-ip> ubuntu@<data-service-ip>
```

## Deploy a new version

**On your Mac** (or any machine with the key loaded with `ssh-add`), from the repo root
```bash
deploy/deploy.sh
```

It logs in to Chess-Stockfish with your key forwarded and deploys `main` from GitHub: `npm ci`, the client build and the server's install in a fresh clone first, so a failed install or build changes nothing; then the data service, then the chess server's copy and restart. Each instance keeps its `.env` files, `auth0-jwks.json`, images and audio. It checks the data service's `/health`, the chess server's `/api/chess/levels`, that `/api/health` says `"dynamodb":"ok"` (the chess server's signed calls to the data service work), then `https://chess.aws-prac-route53.com/api/chess/levels`.

The deploy stops before changing anything unless the latest CI run on the branch passed, and it deploys only the commit that run tested. It reads the run with `gh`, so `gh` must be installed and signed in (`gh auth login`). If CI is still running, wait for it. For an emergency fix that can't wait for CI:
```bash
deploy/deploy.sh --skip-ci
```

A restart waits for running requests to finish, so a game closing during a deploy still gets its lists and rating. See [deploy/README.md → Updating, logs and fixes](deploy/README.md#updating-logs-and-fixes).

It worked when the last line is `OK: deploy finished and the site is up.` and the exit code is 0. Any other ending names the step that failed and whether anything changed. A `WARNING` about a `.service` file means the unit changed and needs installing: see [deploy/README.md → Updating, logs and fixes](deploy/README.md#updating-logs-and-fixes).

**Go back to the version before the last deploy**
```bash
deploy/deploy.sh --rollback
```

It restores the saved copy (`~/chess-previous` on Chess-Stockfish, `~/data-service-previous` on the data service), including `client/dist` and `node_modules`, so nothing is installed or built. It doesn't undo `.env` or unit changes, and only one version is kept: rolling back twice changes nothing. A deploy that fails keeps the last good copy, even if you run the deploy again.

**The data service's packages changed** (`data-service/package-lock.json`). The deploy stops before changing anything, because the data service has no internet. Open an upkeep window around the install.

**On your Mac** (in `terraform/aws-enviroment`)
```bash
terraform apply -var maintenance=true
```

**On your Mac** (from the repo root)
```bash
deploy/deploy.sh --data-service-packages
```

**On your Mac** (in `terraform/aws-enviroment`): close the window, about 4.5¢ an hour while it's open
```bash
terraform apply
```

### Deploy by hand

For when a step has to happen between the copy and the restart, like the key change in [SECURITY.md](SECURITY.md#session-keys). `deploy/deploy.sh` does the same steps. Data service first, then the chess server.

**On Chess-Stockfish** (logged in with `ssh -A`)
```bash
set -e
rm -rf /tmp/chess-new && git clone --depth 1 --branch main https://github.com/Joeychez23/Chess.git /tmp/chess-new

# DATA SERVICE: KEEPS ITS .env, auth0-jwks.json & node_modules
rsync -a --delete --exclude node_modules --exclude .env --exclude auth0-jwks.json --exclude test /tmp/chess-new/data-service/ ubuntu@<data-service-ip>:/opt/data-service/
ssh ubuntu@<data-service-ip> 'sudo systemctl restart data-service && sleep 2 && journalctl -u data-service -n 5 --no-pager'
curl -s http://<data-service-ip>:8090/health; echo

# CHESS SERVER: KEEPS ITS .env, node_modules, images & audio
rsync -a --delete --exclude .env --exclude node_modules --exclude dist --exclude /.git --exclude /stockfish --exclude /terraform --exclude /data-service --exclude /client/src/images --exclude /client/src/audio /tmp/chess-new/ /opt/chess/
cd /opt/chess && npm ci && npm run build
cd server && npm ci --omit=dev && sudo systemctl restart chess
sleep 2 && journalctl -u chess -n 20 --no-pager
rm -rf /tmp/chess-new
```

It worked when:
- the data service's journal says `Data service on http://<data-service-ip>:8090`;
- `/health` prints `{"status":200,"message":"OK"}`;
- the chess journal has no `Missing required environment variable`.

## Check a `.env` without showing it

**On Chess-Stockfish**
```bash
sudo grep -oE '^[A-Z0-9_]+=' /opt/chess/server/.env
```

**On the data service**
```bash
sudo grep -oE '^[A-Z0-9_]+=' /opt/data-service/.env; ls -l /opt/data-service/auth0-jwks.json
```

| `server/.env` (Chess-Stockfish) needs | `/opt/data-service/.env` needs |
|---|---|
| `API_PORT` (`8080`) | `DATA_SERVICE_HOST` (`<data-service-ip>`) |
| `AUTH0_ISSUER_BASE_URL_ORIGIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET` | `DATA_SERVICE_PORT` (`8090`) |
| `CLIENT_URL` | `DATA_SERVICE_SECRET` (the same as the server's) |
| `ENGINE_URL` (`http://127.0.0.1:3001/v1`) | `SESSION_PRIVATE_KEY` |
| `DATA_SERVICE_URL` (`http://<data-service-ip>:8090`) | `AUTH0_ISSUER_BASE_URL_ORIGIN`, `AUTH0_CLIENT_ID` (the same as the server's) |
| `DATA_SERVICE_SECRET` | `DYNAMODB_REGION` (optional, `us-west-2`) |
| `SESSION_PUBLIC_KEY` | and the file `auth0-jwks.json` next to it |
| `CHAT_ENABLED` (`true` turns in-game chat on; left out, chat is off) | `ADMIN_PLAYER_IDS` (the same as the server's) |
| `ADMIN_PLAYER_IDS` (optional: the player ids, without `auth0|`, who can open `/reports`) | |
| `EMAIL_FROM`, `NOTIFY_SECRET` (optional: both set turns notification email on; the sender is an address on the domain SES verified) | |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (optional: all three set turns browser push on; make the pair once with `npx web-push generate-vapid-keys`) | |
| **No** `JWT_SECRET` | **No** `JWT_SECRET` |

**Chat needs the `report_db` table first.** Run `terraform apply` before deploying a version with chat (1.22.0 on): the data service's health check reads `report_db`, so without the table `/api/health` answers 503 (the `chess-site-down` alarm), the deploy fails its last check and every report answers 500.

**Notifications need Terraform first too.** Run `terraform apply` before deploying 1.23.0 on: the data service puts timed friend games on the `due-games` index and the chess server asks for it every 10 minutes, and email needs the SES identity, its DKIM records and the server role's `ses:SendEmail`. Then add the five values above to the chess server's `.env` (they are not in Terraform) and deploy the data service before the server. A new AWS account is in the SES sandbox and only mails verified addresses until AWS moves it out (terraform/README.md -> Email). Without the values, email and push stay off and nothing else changes.

## Editing a `.env`

The data service's `.env` is owned by `dataservice` with mode 600: every command on it needs `sudo`. A plain `nano`, `cat` or `>>` gets "Permission denied".

**On the data service**
```bash
sudo nano /opt/data-service/.env
sudo systemctl restart data-service && journalctl -u data-service -n 5 --no-pager
```

**On Chess-Stockfish**
```bash
sudo nano /opt/chess/server/.env
sudo systemctl restart chess && journalctl -u chess -n 10 --no-pager
```

Multi-line keys go in double quotes, with every line:
```
SESSION_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----
...
-----END PUBLIC KEY-----"
```

**A pasted block (heredoc) didn't save:** the paste broke the `<<'EOF'` part. Use `sudo nano`, or append one line at a time.

**On the data service**
```bash
sudo sh -c 'printf "%s\n" "NAME=value" >> /opt/data-service/.env'
```

## What you see, and the fix

### `chess` won't start

**`Missing required environment variable SESSION_PUBLIC_KEY`:** the new code is deployed, but the server doesn't have the public half of the data service's key yet. Print it from the data service's private key.

**On the data service**
```bash
cd /opt/data-service && sudo -u dataservice /usr/local/bin/node24 -e 'require("dotenv").config({ quiet: true }); console.log(require("crypto").createPublicKey(process.env.SESSION_PRIVATE_KEY).export({ type: "spki", format: "pem" }))'
```

**On Chess-Stockfish:** paste it as `SESSION_PUBLIC_KEY="..."` (all lines, in quotes), then restart
```bash
sudo nano /opt/chess/server/.env
sudo systemctl restart chess && journalctl -u chess -n 10 --no-pager
```

If the data service has no `SESSION_PRIVATE_KEY` either, make the key first ([Make the session key](#make-the-session-key)).

**`Missing required environment variable DATA_SERVICE_SECRET`** (or `is too short`): copy the data service's value.

**On the data service**
```bash
sudo grep '^DATA_SERVICE_SECRET=' /opt/data-service/.env
```

**On Chess-Stockfish:** add it with `DATA_SERVICE_URL=http://<data-service-ip>:8090`, then restart
```bash
sudo nano /opt/chess/server/.env
cd /opt/chess/server && npm ci --omit=dev && sudo systemctl restart chess
```

**`Missing required environment variable AUTH0_...`:** the Auth0 values are in your Mac's `server/.env`. Copy them into the instance's.

**`SESSION_PUBLIC_KEY isn't a P-256 public key in PEM`:** the key lost its quotes or a line, or it's the private key. Paste the output of the print command above again, in quotes.

### `data-service` won't start

**`Missing required environment variable AUTH0_ISSUER_BASE_URL_ORIGIN`** (or `AUTH0_CLIENT_ID`)

**On Chess-Stockfish:** print the values
```bash
sudo grep -E '^AUTH0_(ISSUER_BASE_URL_ORIGIN|CLIENT_ID)=' /opt/chess/server/.env
```

**On the data service:** add both lines, then restart
```bash
sudo nano /opt/data-service/.env
sudo systemctl restart data-service && journalctl -u data-service -n 5 --no-pager
```

**`Missing required environment variable SESSION_PRIVATE_KEY`:** see [Make the session key](#make-the-session-key).

**`SESSION_PRIVATE_KEY isn't a P-256 key in PEM`:** the key lost its quotes or a line. Open the `.env` with `sudo nano` and check that it runs from `"-----BEGIN` to `-----END PRIVATE KEY-----"`.

**`Can't read Auth0's keys from .../auth0-jwks.json`:** the file is missing, or isn't JSON.

**On your Mac**
```bash
curl -s https://<AUTH0_ISSUER_BASE_URL_ORIGIN>/.well-known/jwks.json -o data-service/auth0-jwks.json
scp -J ubuntu@<chess-ip> data-service/auth0-jwks.json ubuntu@<data-service-ip>:/tmp/
```

**On the data service**
```bash
sudo install -o dataservice -g dataservice -m 644 /tmp/auth0-jwks.json /opt/data-service/auth0-jwks.json
sudo systemctl restart data-service && journalctl -u data-service -n 5 --no-pager
```

**`Missing required environment variable DATA_SERVICE_SECRET`:** use the same value as the chess server's.

**On Chess-Stockfish**
```bash
sudo grep '^DATA_SERVICE_SECRET=' /opt/chess/server/.env
```

**On the data service:** add it, then restart
```bash
sudo nano /opt/data-service/.env
```

**`Cannot find module ...`:** its packages aren't installed. See the upkeep window under [Deploy a new version](#deploy-a-new-version).

### Commands that fail

**`Unit data-service.service not found`:** you're on Chess-Stockfish, not the data service. Run `hostname`, then log in to the right one.

**`scp: stat local "data-service/auth0-jwks.json": No such file or directory`:** your shell isn't in `chess-frontend`. Use the full path (`data-service/auth0-jwks.json`).

**`ubuntu@<data-service-ip>: Permission denied (publickey)`, from Chess-Stockfish:** Chess-Stockfish has no key for the data service. It uses your Mac's, forwarded.

**On your Mac**
```bash
ssh-add ~/.ssh/key-10-14-26.pem
ssh -A ubuntu@<chess-ip>
```

Or do the step on the data service itself (`ssh -J` from your Mac).

**`Permission denied` on `/opt/data-service/.env`:** use `sudo` (see [Editing a `.env`](#editing-a-env)).

**`npm ci` on the data service hangs or says `ENOTFOUND` / `ETIMEDOUT`:** it has no internet. Open an upkeep window first.

### The site is up but something's wrong

**Pages answer "Try again in a moment", and the chess journal says `no answer in 3 seconds` or `fetch failed`:** the chess server can't reach the data service.

**On Chess-Stockfish**
```bash
curl -s http://<data-service-ip>:8090/health; echo
sudo grep '^DATA_SERVICE_URL=' /opt/chess/server/.env    # http://<data-service-ip>:8090
```

**On the data service**
```bash
sudo systemctl status data-service --no-pager
sudo grep '^DATA_SERVICE_HOST=' /opt/data-service/.env       # <data-service-ip>, never 127.0.0.1
```

**The chess journal says `refused the signature (Bad signature)`:** the two `DATA_SERVICE_SECRET` values differ. Make them the same in both `.env` files and restart both.

**The chess journal says `refused the signature (Request too old)`:** the clocks are more than 30 seconds apart. `NTP service` should be `active`.

**On Chess-Stockfish, then on the data service**
```bash
timedatectl
```

**Signing in or refreshing answers 503, and the chess journal says `its tokens are signed with key ...`:** `SESSION_PUBLIC_KEY` isn't the half of the data service's key. Print it again (see [`chess` won't start](#chess-wont-start)), replace it, and restart `chess`.

**Logins land back on the site signed out.**

**On the data service**
```bash
journalctl -u data-service --since "15 min ago" | grep "session/login"
```

| The line says | Fix |
|---|---|
| `Bad id token: unknown key` | Auth0 changed its key: save `auth0-jwks.json` again |
| `jwt audience invalid` / `jwt issuer invalid` | `AUTH0_CLIENT_ID` / `AUTH0_ISSUER_BASE_URL_ORIGIN` differ from the server's |
| `not this user` / `not this email` | The login isn't a database (`auth0\|`) user, e.g. a social login |
| `already used` / `maxAge exceeded` | A replayed or slow login, so try again |
| (no line) | The chess server didn't get that far. Check `journalctl -u chess -n 30` for `Login failed` |

**Everyone was signed out after a deploy** and the data service logs `401 Bad refresh token`: this is expected once after #252, or after the key changes. Players sign in again.

**Every request says "Player is not in this game", and the data service logs `401 Bad player token`:** the two machines run different versions. Deploy the same commit on both.

**The chess journal says `Data service: ... 500`, and the data service's journal shows `AccessDeniedException`:** the data service can't reach the tables.

**On the data service**
```bash
aws dynamodb get-item --region us-west-2 --table-name user_db --key '{"user_id":{"S":"none"}}'   # {} = allowed
```

**The site breaks with `AccessDeniedException` on Chess-Stockfish:** old chess server code that still talks to DynamoDB, after #250 removed its access. Deploy current `main`.

**The AI is slow:** `ENGINE_URL` isn't `http://127.0.0.1:3001/v1`, so it goes out to the public engine.

**On Chess-Stockfish**
```bash
sudo grep '^ENGINE_URL=' /opt/chess/server/.env
systemctl status chess-engine-api --no-pager
```

## Alerts

Emails from AWS, set up in [deploy/README.md → 12. Monitoring](deploy/README.md#12-monitoring). Each one also emails `OK` when it clears.

**`chess-site-down`:** see which part is down.

**On your Mac**
```bash
curl -s -o /dev/null -w '%{http_code}\n' https://chess.aws-prac-route53.com/; curl -s https://chess.aws-prac-route53.com/api/health; echo
```

| You see | What's down | Fix |
| --- | --- | --- |
| `502` or no answer | The chess server or nginx | `sudo systemctl status chess nginx` and `journalctl -u chess -n 30`, then [`chess` won't start](#chess-wont-start) |
| `"engine":"down"` | The engine. Every AI level plays at about level 1 | `sudo systemctl status chess-engine-api`, `sudo systemctl restart chess-engine-api` |
| `"dynamodb":"down"` | The data service or DynamoDB | `journalctl -u chess -n 30 \| grep HEALTH` says why. `curl -s http://<data-service-ip>:8090/health` tells the data service apart from DynamoDB, then [`data-service` won't start](#data-service-wont-start). On the data service: `journalctl -u data-service -n 30 \| grep HEALTH` |

**`chess-stockfish-failed`:** the AI played a weak backup move. One now and then is a slow engine. If it repeats, treat it as `"engine":"down"` above.

**On Chess-Stockfish**
```bash
journalctl -u chess --since "15 min ago" | grep "STOCKFISH FAILED"
```

**`chess-server-5xx`:** players got errors.

**On Chess-Stockfish**
```bash
journalctl -u chess --since "15 min ago" | grep -E "HTTP 5[0-9][0-9] |Data service"
```

**`chess-dynamodb-throttled-*`:** moves are slow or failing. The tables are on-demand, so a throttle means a hot key or a sudden burst; look at the table's **Monitor** tab in the DynamoDB console.

## Logs

**In CloudWatch, from your Mac** (the chess server's, kept 30 days)
```bash
aws logs tail /chess/server --region us-west-2 --since 1h
aws logs tail /chess/server --region us-west-2 --since 1d --filter-pattern '"CLIENT ERROR"'   # what's failing in players' browsers
```

**On Chess-Stockfish**
```bash
journalctl -u chess -n 40 --no-pager
journalctl -u chess -f                                         # live
journalctl -u chess --since "15 min ago" | grep "Data service"
```

**On the data service**
```bash
journalctl -u data-service -n 40 --no-pager
journalctl -u data-service --since today | grep -c REFUSED     # how many refusals today
journalctl -u data-service --since today | grep REFUSED | tail -20
```

Many 401s mean a version or secret mismatch, or something without the secret calling it. 400s or 403s mean a bug, or requests that aren't the chess server's own.

## Keys and secrets

### Make the session key

**On the data service**
```bash
openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt -out /tmp/session-key.pem
openssl pkey -in /tmp/session-key.pem -pubout                 # the public half, for the chess server
sudo sed -i '/^SESSION_PRIVATE_KEY=/,/END PRIVATE KEY/d' /opt/data-service/.env   # removes an old one
{ printf 'SESSION_PRIVATE_KEY="'; cat /tmp/session-key.pem; printf '"\n'; } | sudo tee -a /opt/data-service/.env >/dev/null
rm /tmp/session-key.pem
sudo systemctl restart data-service && journalctl -u data-service -n 5 --no-pager
```

**On Chess-Stockfish:** remove the old public key, then paste the new one as `SESSION_PUBLIC_KEY="..."`
```bash
sudo sed -i '/^SESSION_PUBLIC_KEY=/,/END PUBLIC KEY/d' /opt/chess/server/.env
sudo nano /opt/chess/server/.env
sudo systemctl restart chess && journalctl -u chess -n 10 --no-pager
```

A new key signs everyone out once. To change it without that, see [data-service/README.md → Changing the session key](data-service/README.md#changing-the-session-key).

### A key or secret was shown somewhere it shouldn't be

- **`SESSION_PRIVATE_KEY`:** make a new one (above).
- **`DATA_SERVICE_SECRET`:** make a new one, put it in both `.env` files, and restart both.

  **On your Mac**
  ```bash
  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
  ```

  To change it without any refusals, use `DATA_SERVICE_SECRET_OLD` ([data-service/README.md](data-service/README.md)).
- **`AUTH0_CLIENT_SECRET`:** rotate it in the Auth0 dashboard (Applications → the app → Settings), then update `server/.env` and restart `chess`.

## Changed files that need more than a restart

**`deploy/chess.service` changed**

**On Chess-Stockfish**
```bash
sudo cp /opt/chess/deploy/chess.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl restart chess
```

**`deploy/data-service.service` changed**

**On your Mac**
```bash
scp -J ubuntu@<chess-ip> deploy/data-service.service ubuntu@<data-service-ip>:/tmp/
```

**On the data service**
```bash
sudo cp /tmp/data-service.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl restart data-service
```

**`deploy/chess-logs.service` changed**

**On Chess-Stockfish**
```bash
sudo cp /opt/chess/deploy/chess-logs.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl restart chess-logs
```

**`deploy/nginx.conf` changed:** copying it removes certbot's HTTPS block, so run certbot again ([deploy/README.md → 7. nginx and HTTPS](deploy/README.md#7-nginx-and-https)).

**On Chess-Stockfish**
```bash
sudo cp /opt/chess/deploy/nginx.conf /etc/nginx/sites-available/chess && sudo nginx -t && sudo systemctl reload nginx
```

## Roll back

To the version before the last deploy: `deploy/deploy.sh --rollback` on your Mac ([Deploy a new version](#deploy-a-new-version)).

Further back: follow [Deploy by hand](#deploy-by-hand), but clone the whole history (no `--depth 1`) and check out the commit before the `rsync`s:

**On Chess-Stockfish**
```bash
rm -rf /tmp/chess-new && git clone https://github.com/Joeychez23/Chess.git /tmp/chess-new && git -C /tmp/chess-new checkout <commit>
```

 Going back to code from before #252 (`112b1c0` or older) also needs `JWT_SECRET` back in both `.env` files, the same value in each. Code from before #249 (`8414ecc`) talks to DynamoDB itself, and needs #250's role policy back (revert it in Terraform, then `terraform apply` on your Mac).
