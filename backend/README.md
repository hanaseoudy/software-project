<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observer](https://observer.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).


## Backend audit regression checks

Run commands from `backend`, where `package.json` is located. Node 24 is used in CI.
On PowerShell use `npm.cmd` if execution policy prevents `npm.ps1` from running.
The installed dependencies require `NODE_OPTIONS=--experimental-vm-modules` for Jest.

E2E tests require a **disposable local MongoDB**, never the shared Atlas database.
For example, start `docker run --rm -d --name travel-e2e -p 127.0.0.1:27029:27017 mongo:8`, then:

```powershell
$env:NODE_OPTIONS='--experimental-vm-modules'
$env:TEST_MONGODB_URI='mongodb://127.0.0.1:27029'
npm.cmd run lint
npm.cmd run build
npm.cmd run test -- --ci --runInBand
npm.cmd run test:e2e -- --ci --runInBand
```

Stop your test container afterward with `docker stop travel-e2e`.
`test/setup-e2e.ts` runs before application imports, refuses remote hosts and URI
options/credentials/database paths, overrides `MONGODB_URI`, and generates a unique
`travel_e2e_<uuid>` database. It also supplies ephemeral JWT secrets and upload storage.
The suite drops only its generated database and removes only its temporary upload
directory. CI starts its own MongoDB service and runs all four checks. No Atlas
credentials are needed. If a run is forcibly terminated, discard its test container.

Configuration and compatibility:

- Uploaded images (GEN-08) are stored in MongoDB GridFS (`uploads.files` / `uploads.chunks`),
  so they survive restarts and redeploys on hosts without a persistent disk. Image URLs
  (`/api/uploads/<category>/<uuid>.<ext>`) are unchanged; images saved in `UPLOADS_DIR`
  before this change are still served, checked and deleted.
- `UPLOADS_DIR` accepts relative or absolute paths; relative paths resolve against the
  backend process working directory. File URLs and upload/deletion behavior are unchanged.
- Image responses use `Cache-Control: no-cache`. Existing image-serving authorization
  is unchanged; this header alone does not provide private image access.
- A MongoDB URI without an explicit database emits a credential-free warning. The URI
  and driver behavior are unchanged. `authSource=admin` is not an application database
  selection; add `/travel_booking` before the query string if that is the intended database.
- Swagger registers `cookie` (legacy access-cookie alias), `access_token`, and
  `refresh_token`. Authentication cookie settings and route authorization are unchanged.
- Refresh replay still revokes the whole session. Parallel requests using the same
  refresh token yield one success and one 401, then the winning tokens are also revoked.
  Clients must serialize refresh requests. Changing this policy requires team approval.

Deferred by explicit request (2026-11-12):

- GEN-11: flight statuses retain `HELD`, omit `COMPLETED`, and default to `HELD`.
  This differs from the reviewed lifecycle (PendingPayment, Confirmed, Completed,
  Expired, Cancelled). No schema or database migration was performed. Any future
  migration must distinguish active holds from expired holds; an enum change alone
  will not implement the booking lifecycle.
- ACC-05: lockout implementation is unchanged. Tests characterize five 401 failures,
  a subsequent 423, a 15-minute lock, and reset after successful login. They do not
  establish concurrency safety of the existing two-update failed-login logic. The
  fifth-attempt lockout message and concurrency/reset concerns remain for team review.
