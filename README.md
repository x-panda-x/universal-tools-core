# Universal Tools Core

A small, browser-oriented TypeScript toolkit extracted from the actual Universal Tools project. It contains the text, line, date, ratio, duration, discount, aspect-ratio and color calculation functions used in the local application. Operations run on supplied values, without sending them to a service.

This is an initial source release of the reusable core, not the full website or a hosted service. The project has not established public usage, download counts or downstream adoption.

## Included

- Text comparison, Unicode Base64 and URL-component encoding/decoding.
- Duplicate line removal, locale-aware sorting, find/replace, whitespace normalization, line numbering and list comparison.
- Case conversion, date and Unix timestamp conversion, percentage changes and date differences.
- Ratio, duration, discount and aspect-ratio calculations, color conversion and contrast.

The original bounded input checks and tests are retained. The extracted error helpers and capability entries are separated from the web application's broader registry.

## Use and test

Install Node.js 20 or later. Run:

```sh
npm ci
npm test
npm run typecheck
```

Example TypeScript:

```ts
import { processLineJob, processCalculatorJob } from './src/index';
const unique = processLineJob({ id: 'T03', text: 'pear\napple\npear', mode: 'exact' });
const ratio = processCalculatorJob({ id: 'C02', a: '3', b: '1', c: '1' });
```

Use the exported types and tests for the supported operations and limits.

## License and provenance

MIT. The Universal Tools application is based on the MIT-licensed [OmniTools](https://github.com/iib0011/omni-tools) project; its copyright and license are retained. This snapshot contains the reusable Universal Tools core implementation and accompanying synthetic unit tests, not the original app's entire dependency tree. The diff dependency is installed separately under its own license. No private repository history, customer files, accounts, credentials, deployment configuration, or production data are included.
