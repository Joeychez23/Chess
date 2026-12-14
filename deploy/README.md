# Deploy

<div align="center">

[Home](../README.md) · [Client](../client/README.md) · [Server](../server/README.md) · [Data service](../data-service/README.md) · **Deploy** · [Terraform](../terraform/README.md) · [Setup & fixes](../SETUP.md)

</div>

---

```text
browser ──HTTPS──> nginx ──> chess server :8080 ──http://127.0.0.1:3001──> chess-engine-api ──> Stockfish 19
   │                         (Express + Socket.IO,
   │                          serves client/dist)
   └──HTTPS──> CloudFront (assets.chess.aws-prac-route53.com) ──> S3: images/, audio/
```

One EC2 instance runs the chess server and
[chess-engine-api](../../chess-engine-api). The browser loads the page and calls
`/api` and `/socket.io` on `chess.aws-prac-route53.com`. The session cookies
only work on that domain, so the same Express server serves the client (not
S3). CloudFront only serves the images and audio.

In order:

1. [Terraform](../terraform/README.md): the IAM role, the DNS records, CloudFront for the
   assets, and the DynamoDB tables.
2. chess-engine-api's
   [Deploy to EC2](../../chess-engine-api/README.md#deploy-to-ec2): launches the
   instance, moves the Elastic IP, builds Stockfish 19, and starts the engine.
3. [The chess server](#1-before-you-start) on the same instance.

## 1. Before you start

- The engine is running on the instance (chess-engine-api's steps 1–7).
- The instance has the `EC2_Chess_DynamoDB` instance profile. To add it to an
  instance that's already running: **EC2 → Actions → Security → Modify IAM
  role**.
- `dig +short chess.aws-prac-route53.com` prints the Elastic IP. certbot checks
  it in step 7.

## 2. Auth0

In the Auth0 app's settings, leave **Allowed Callback URLs** and **Allowed
Logout URLs** empty: players sign in on our own page.

In **Advanced Settings** -> **Grant Types**, enable **Password** and **Client
Credentials** (the Management API: `read:users` for `getAuth0User()` and
`delete:users` for Delete my account), and turn off
**Authorization Code**. In the Auth0
tenant settings, enable **Trust Token Endpoint IP Header** so Auth0 can use the
`auth0-forwarded-for` header for login protection.

## 3. Copy the code

From your Mac, in this folder:

```bash
ssh -i ~/path/to/key.pem ubuntu@<elastic-ip> 'sudo mkdir -p /opt/chess && sudo chown ubuntu: /opt/chess'
rsync -av --exclude node_modules --exclude .env --exclude dist --exclude .DS_Store \
  --exclude /.git --exclude /stockfish --exclude /terraform --exclude /data-service \
  --exclude /client/src/images --exclude /client/src/audio \
  -e "ssh -i ~/path/to/key.pem" ./ ubuntu@<elastic-ip>:/opt/chess/
```

That leaves out your `.env` files (the instance gets its own in step 4), the
local Stockfish build, the Terraform state, and the images and audio
(CloudFront serves them). Both `package-lock.json` files are committed, so
`npm ci` installs the same versions on the instance as everywhere else.

## 4. `.env` files

Copy both from your Mac, then change what's different on the instance:

```bash
scp -i ~/path/to/key.pem client/.env ubuntu@<elastic-ip>:/opt/chess/client/.env
scp -i ~/path/to/key.pem server/.env ubuntu@<elastic-ip>:/opt/chess/server/.env
```

`client/.env` is read when the client is built. Check that
`CHESS_ASSETS_URL` is `https://assets.chess.aws-prac-route53.com` (no version
folder, [client/README.md](../client/README.md#setup)), not `.`:
every sprite, sound, and the favicon load from it.

`server/.env`, on the instance (`nano /opt/chess/server/.env`):

| Variable | On the instance |
| --- | --- |
| `API_PORT` | `8080`. chess-engine-api has 3001, and `deploy/nginx.conf` forwards to 8080 |
| `CLIENT_URL` | `https://chess.aws-prac-route53.com/` |
| `ENGINE_URL` | `http://127.0.0.1:3001/v1` |
| `LICHESS_TOKEN` | Optional: a Lichess personal access token with no scopes, for the opening explorer (without it the explorer answers 503). Never commit it |
| `SESSION_PUBLIC_KEY` | The public half of the live data service's key ([Making the session keys](../data-service/README.md#making-the-session-keys)), not your Mac's, so a session made on your Mac can't be used on the live site |
| `DATA_SERVICE_URL` | `http://<data-service-ip>:8090`, the data service's private IP ([Data service instance](../terraform/README.md#data-service-instance)) |
| `DATA_SERVICE_SECRET` | A new one (the command is in `server/.env.example`). The same value goes in the data service's `.env` in step 10 |

The server won't start without `SESSION_PUBLIC_KEY` and `DATA_SERVICE_SECRET`.
On a new setup, make the session key on the data service first (step 10, with
its instance from [Data service instance](../terraform/README.md#data-service-instance)), or fill
these in before step 6.

The Auth0 values stay the same. Step 6 hands the file to the service's user
and locks it.

## 5. Install and build

On the instance:

```bash
cd /opt/chess
npm ci
npm run build
cd server && npm ci --omit=dev
```

`npm run build` bundles the client into `client/dist`. The service only runs
the server (not `npm start`), so restarting it doesn't rebuild the client:
build again after copying new client code.

## 6. Start the server

The server runs as its own user, `chess`, with no sudo and no login (#302).
The code stays owned by `ubuntu`, so updates copy it as before, and `chess` can
only read it. Only `server/.env` belongs to `chess`, readable by nobody else:
after this, read or edit it with `sudo` (`sudo nano /opt/chess/server/.env`).

```bash
readlink -f /usr/local/bin/node24      # must not be under /home (see below)
sudo useradd --system --no-create-home --shell /usr/sbin/nologin chess
sudo chown chess:chess /opt/chess/server/.env && sudo chmod 600 /opt/chess/server/.env
cd /opt/chess
sudo cp deploy/chess.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now chess
curl -s localhost:8080/api/chess/levels
```

`/api/chess/levels` answers without DynamoDB or Auth0, so it only checks that
the server is up. The service runs with `NODE_ENV=production`, which makes the
session cookies HTTPS-only: logging in only works through `https://`, after
step 7.

The unit has the same sandbox as the data service's: the whole system is
read-only to it (`ProtectSystem=strict`), home folders are hidden
(`ProtectHome`), and it can't gain privileges or capabilities. The server
writes no files, so nothing needs to be writable. Because home folders are
hidden, `/usr/local/bin/node24` can't point into `/home/ubuntu/.nvm`: if
`readlink` shows a `/home` path, install Node 24 in `/opt/nvm` the way step 10
does (`/opt/nvm` owned by `ubuntu`, then `sudo ln -sf "$(nvm which 24)"
/usr/local/bin/node24`). If the service won't start, `journalctl -u chess -n 20`
shows why: `EACCES` on `.env` means the `chown` was skipped, `203/EXEC` means
`node24` points somewhere it can't reach.

## 7. nginx and HTTPS

```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/chess
sudo ln -s /etc/nginx/sites-available/chess /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d chess.aws-prac-route53.com
```

`deploy/nginx.conf` forwards everything to the server on 8080, passes
Socket.IO's WebSocket upgrade through, and allows 10 requests per second per
IP (bursts of 40). The server also limits making games itself (see [Chess API](../server/README.md#chess-api)). Its upgrade variable is named `$chess_connection_upgrade`
because chess-engine-api's site on the same instance already defines
`$connection_upgrade`, and nginx won't start with two.

The security headers (#191) come from the server, not nginx
(`server/middleware/securityHeaders.js`): a Content-Security-Policy that allows
this site and `CHESS_ASSETS_URL`, `frame-ancestors 'none'`,
`nosniff` and `Referrer-Policy`. HSTS (one year) is only sent when
`NODE_ENV=production`, so keep certbot's HTTP -> HTTPS redirect. Set
`CHESS_ASSETS_URL` in `server/.env` too if the assets aren't on
`https://assets.chess.aws-prac-route53.com`, or the sprites are blocked. Check
the live site with https://securityheaders.com or Mozilla Observatory.

## 8. Check it

- Open `https://chess.aws-prac-route53.com`, log in, and play a level 8 game.
  `journalctl -u chess -f` should show no `STOCKFISH FAILED` line. If it
  does, check `curl -s localhost:3001/health`.
- Play a friend game in two browsers (or one private window) to check that
  moves arrive over Socket.IO.
- `sudo systemctl status chess chess-engine-api nginx` shows all three running.

## 9. Make an AMI

Once everything works: **EC2 → Instances**, select it, **Actions → Image and
templates → Create image**. If the instance is ever lost, launch from that AMI
with the `EC2_Chess_DynamoDB` instance profile and move the Elastic IP
(chess-engine-api's step 2). Both services start on boot. Keep the AMI private:
it has your `.env` secrets and a Stockfish binary in it (see
[Stockfish license](../README.md#stockfish-license)).

The data service's instance needs no AMI: Terraform makes it again
([Data service instance](../terraform/README.md#data-service-instance)) and step 10 installs it.

## 10. The data service

The data service runs on its own private instance (`<data-service-ip>`, made by
Terraform in [Data service instance](../terraform/README.md#data-service-instance)), as its own user
`dataservice`. It has no internet, so the installs happen in an upkeep window.
Everything is copied from your Mac through `Chess-Stockfish`, and SSH goes
through it too. Put the key in your agent first: `ssh-add ~/path/to/key.pem`.

1. **Open an upkeep window**, then on the data service
   (`ssh -J ubuntu@<chess-ip> ubuntu@<data-service-ip>`), update it and install
   Node 24 where its user can run it. nvm goes in `/opt/nvm`, not a home
   folder, because the service can't read home folders:

   ```bash
   # terraform/aws-enviroment, on your Mac
   terraform apply -var maintenance=true

   # on the data service
   sudo apt update && sudo apt upgrade -y
   sudo useradd --system --no-create-home --shell /usr/sbin/nologin dataservice
   sudo mkdir -p /opt/nvm /opt/data-service && sudo chown ubuntu: /opt/nvm /opt/data-service
   export NVM_DIR=/opt/nvm
   curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
   . /opt/nvm/nvm.sh && nvm install 24
   sudo ln -sf "$(nvm which 24)" /usr/local/bin/node24   # deploy/data-service.service runs this path
   ```

2. **Copy the code and the unit** from your Mac, then install the packages
   while the window is still open:

   ```bash
   # on your Mac, in this folder
   rsync -av --delete --exclude node_modules --exclude .env --exclude auth0-jwks.json --exclude test --exclude .DS_Store --exclude '* 2*' \
     -e "ssh -J ubuntu@<chess-ip>" data-service/ ubuntu@<data-service-ip>:/opt/data-service/
   scp -J ubuntu@<chess-ip> deploy/data-service.service ubuntu@<data-service-ip>:/tmp/

   # on the data service
   cd /opt/data-service && . /opt/nvm/nvm.sh && npm ci --omit=dev
   ```

   `--exclude '* 2*'` leaves out macOS's duplicate copies ("index 2.js"), and
   `--delete` doesn't touch the excluded `.env`, `auth0-jwks.json` and `node_modules`.

3. **Close the window**:

   ```bash
   terraform apply   # terraform/aws-enviroment, on your Mac
   ```

4. **The `.env`**, only readable by `dataservice`:

   | Variable | On the data service |
   | --- | --- |
   | `DATA_SERVICE_HOST` | `<data-service-ip>`, its private IP (it never listens on `0.0.0.0`) |
   | `DATA_SERVICE_PORT` | `8090` |
   | `SESSION_PRIVATE_KEY` | A new key made on this instance ([Making the session keys](../data-service/README.md#making-the-session-keys)). Its public half goes in the server's `.env` as `SESSION_PUBLIC_KEY` |
   | `AUTH0_ISSUER_BASE_URL_ORIGIN` / `AUTH0_CLIENT_ID` | The same values as the server's `.env` |
   | `DATA_SERVICE_SECRET` | The same value as the server's `.env` (step 4). If it doesn't have one yet, make it with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` and put it in both |
   | `DYNAMODB_REGION` | `us-west-2` |

   ```bash
   nano /tmp/data-service.env                                   # on the data service
   sudo install -o dataservice -g dataservice -m 600 /tmp/data-service.env /opt/data-service/.env
   rm /tmp/data-service.env
   ```

   No AWS keys go anywhere. It uses its instance's role, `EC2_Chess_DataService`.
   Then save Auth0's keys next to it ([Saving Auth0's keys](../data-service/README.md#saving-auth0s-keys)).

5. **Start it and check it from `Chess-Stockfish`**:

   ```bash
   # on the data service
   sudo cp /tmp/data-service.service /etc/systemd/system/
   sudo systemctl daemon-reload && sudo systemctl enable --now data-service
   journalctl -u data-service -n 5                              # "Data service on http://<data-service-ip>:8090"

   # on Chess-Stockfish
   curl -s http://<data-service-ip>:8090/health                     # {"status":200,"message":"OK"}
   ```

   `/health` doesn't touch DynamoDB. The first real check is step 11.

6. **The session key** ([Making the session keys](../data-service/README.md#making-the-session-keys)):
   make it here and put its public half in the server's `.env` as
   `SESSION_PUBLIC_KEY`. [SETUP.md](../SETUP.md#make-the-session-key) has the commands.

## 11. Check the whole site

1. Restart `chess` with `DATA_SERVICE_URL`, `DATA_SERVICE_SECRET` and
   `SESSION_PUBLIC_KEY` in `server/.env`.
2. Play an AI game (with Restart), a friend game in two browsers (a move, a
   forfeit, a rematch), a guest game, an invite you decline, and change a
   username. Sign in, log out, and check a second browser is signed out within
   15 minutes. Then:

   ```bash
   journalctl -u data-service --since "15 min ago" | grep REFUSED   # on the data service: nothing
   journalctl -u chess --since "15 min ago" | grep "Data service"   # on Chess-Stockfish: nothing
   ```

3. Check only the data service can use the tables (#250). A `put-item` whose
   condition can't be met writes nothing, but shows whether the call was allowed:

   ```bash
   # on Chess-Stockfish: both fail with AccessDeniedException
   aws dynamodb get-item --region us-west-2 --table-name user_db --key '{"user_id":{"S":"iam-check"}}'
   aws dynamodb put-item --region us-west-2 --table-name user_db --item '{"user_id":{"S":"iam-check"}}' --condition-expression "attribute_exists(user_id)"

   # on the data service: get-item answers {}, put-item fails with ConditionalCheckFailedException
   aws dynamodb get-item --region us-west-2 --table-name user_db --key '{"user_id":{"S":"iam-check"}}'
   aws dynamodb put-item --region us-west-2 --table-name user_db --item '{"user_id":{"S":"iam-check"}}' --condition-expression "attribute_exists(user_id)"
   ```

## 12. Monitoring

An uptime check, the chess server's logs in CloudWatch, and email alarms (#194). The alarms are in
[Terraform](../terraform/README.md#monitoring). [SETUP.md → Alerts](../SETUP.md#alerts) says what to do about each one.

1. **Make the alarms.** Set `alert_email` and run `terraform apply`
   ([Monitoring](../terraform/README.md#monitoring)), then **click the link in both emails from AWS**.
   Nothing is delivered until both are confirmed.

2. **Deploy the code** (`deploy/deploy.sh`), so `/api/health` exists:

   ```bash
   curl -s https://chess.aws-prac-route53.com/api/health; echo     # {"status":200,"checks":{"dynamodb":"ok","engine":"ok"}}
   ```

3. **Send the logs**, on Chess-Stockfish:

   ```bash
   # COPIES THE JOURNAL TO A FILE, THE AGENT ONLY READS FILES. journalctl -u chess KEEPS WORKING
   sudo install -d -m 750 /var/log/chess
   sudo cp /opt/chess/deploy/chess-logs.logrotate /etc/logrotate.d/chess-logs
   sudo cp /opt/chess/deploy/chess-logs.service /etc/systemd/system/
   sudo systemctl daemon-reload && sudo systemctl enable --now chess-logs

   # THE CLOUDWATCH AGENT
   curl -fsSLo /tmp/cloudwatch-agent.deb https://amazoncloudwatch-agent.s3.amazonaws.com/ubuntu/amd64/latest/amazon-cloudwatch-agent.deb
   sudo dpkg -i /tmp/cloudwatch-agent.deb && rm /tmp/cloudwatch-agent.deb
   sudo /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a fetch-config -m ec2 -s -c file:/opt/chess/deploy/cloudwatch-agent.json
   ```

4. **Check the logs arrive:** load the site, then on your Mac:

   ```bash
   aws logs tail /chess/server --region us-west-2 --since 10m
   ```

   Lines only appear when the server logs something. To make one, open the site and run
   `Promise.reject(new Error("log test"))` in the browser's console: a `CLIENT ERROR` line should appear within a minute.

5. **Check you get alerted.** This takes the AI down for a few minutes, so pick a quiet time:

   ```bash
   sudo systemctl stop chess-engine-api     # "ALARM: chess-site-down" arrives in about 3 minutes
   sudo systemctl start chess-engine-api    # "OK: chess-site-down" follows

   sudo systemctl stop chess                # the same alarm, with the whole site down
   sudo systemctl start chess
   ```

The data service's logs stay in its journal: its subnet has no way to CloudWatch without a paid VPC endpoint.
Its failures still show up here, through `/api/health` and the chess server's 503s.

## Updating, logs and fixes

To update the live site, run `deploy/deploy.sh` from the repo root: it deploys `main`
once the latest CI run on it passed (`--skip-ci` for an emergency fix),
checks each service and the public site, and reports whether it came back up.
`deploy/deploy.sh --rollback` goes back to the version before the last deploy.
[SETUP.md](../SETUP.md#deploy-a-new-version) has the details, the logs, and a fix for
each error, with the machine each command runs on.

- **Restarts finish what's running:** on `systemctl restart`, both services stop taking
  new requests, finish the running ones, then exit. Sockets on the chess server close and
  clients reconnect. A request stuck past systemd's 90 second `TimeoutStopSec` is killed.
- **Refused requests** are one `REFUSED` line each in the data service's journal
  (route and reason, never a body or token). Many 401s mean a secret or version
  mismatch; 400s or 403s mean a bug, or requests that aren't the chess server's.
- **Changed `deploy/chess.service` or `deploy/data-service.service`?** Copy it to
  `/etc/systemd/system/` and run `sudo systemctl daemon-reload` before the restart.
- **Changed `deploy/chess-logs.service`?** Copy it the same way, then `sudo systemctl restart chess-logs`.
  Not installed yet? `deploy.sh` warns about it until [12. Monitoring](#12-monitoring) is done.
- **Changed `deploy/cloudwatch-agent.json`?** Run the `amazon-cloudwatch-agent-ctl` line in [12. Monitoring](#12-monitoring) again.
- **Changed `deploy/nginx.conf`?** Copy it, then `sudo nginx -t && sudo systemctl reload nginx`.
  The copy replaces certbot's HTTPS block, so run the certbot line again.
- **Rolling back further:** `--rollback` only keeps one version. To go further, deploy
  an older commit by hand. Code from before #252 (`112b1c0`) needs
  the same `JWT_SECRET` back in both `.env` files; code from before #249 (`8414ecc`)
  talks to DynamoDB itself and needs #250's role policy back.

## Layout

```text
deploy/
  deploy.sh                  one command deploy and rollback of the live site
  upload-assets.sh           uploads the images and audio to S3 and clears CloudFront
  chess.service              systemd unit for the server (its own user, read-only system)
  data-service.service       systemd unit for the data service (its own user, read-only system, on the private instance)
  chess-logs.service         systemd unit that copies the chess server's journal to /var/log/chess/server.log
  chess-logs.logrotate       keeps that file small
  cloudwatch-agent.json      sends that file to CloudWatch Logs
  nginx.conf                 nginx site (proxy, Socket.IO WebSockets, rate limit)
```

---

<div align="center">

[Home](../README.md) · [Client](../client/README.md) · [Server](../server/README.md) · [Data service](../data-service/README.md) · **Deploy** · [Terraform](../terraform/README.md) · [Setup & fixes](../SETUP.md)

</div>
