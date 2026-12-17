# Specification 'vc-recognized-entities-test-suite'

This is the repository for vc-recognized-entities-test-suite. You're welcome to contribute! Let's make the Web rock our socks
off!

## Instructions for implementers

The suite tests verifiers. To add yours, add a `vpVerifiers` entry with the
`recognized-entities` tag and an `endpoint` URL to your implementation in
[vc-test-suite-implementations](https://github.com/w3c/vc-test-suite-implementations),
or locally in `localConfig.cjs` at the root of this suite:

```js
module.exports = {
  settings: {},
  implementations: [{
    name: 'My verifier',
    vpVerifiers: [{
      id: 'https://verifier.example/verifiers/z123',
      endpoint: 'https://verifier.example/verifiers/z123/presentations/verify',
      tags: ['recognized-entities']
    }]
  }]
};
```

An entry with the tag but no `endpoint` is listed in the report, and its tests
are skipped.

### The verify endpoint

The `endpoint` can be any URL that takes a `verifiablePresentation` and says
whether it is accepted. A VCALM `/presentations/verify` endpoint fits, but the
path does not matter and the rest of VCALM is not needed.

The suite sends each test case as its own request, without authentication:

```http
POST <endpoint>
Content-Type: application/json

{
  "verifiablePresentation": { ... },
  "options": {"challenge": "...", "domain": "..."}
}
```

- **Many requests, one URL.** The suite posts many presentations to the same
  URL. Each must be judged on its own, as if it were the first.
- **The presentation.** It is signed by a test holder with an `eddsa-jcs-2022`
  `authentication` proof. Its `challenge` is a random value chosen by the
  suite, and its `domain` is the origin of the `endpoint` URL. Its
  `verifiableCredential` holds a credential first, then the recognized entity
  credential that lists that credential's issuer.
- **The options.** They repeat the `challenge` and `domain` of the proof, for
  endpoints that check them. Other endpoints can ignore `options`.

Accept the presentation when it conforms to section 3 of the specification,
and refuse it when it does not:

| Result | Status | Response body |
|---|---|---|
| Accepted | `200` | Optional. `verified`, if present, is `true`. |
| Refused | `400` | Optional. |
| Refused | `200` | `verified` is `false`. |

The body, when there is one, is JSON:

```json
{
  "verified": false,
  "problemDetails": [{
    "type": "https://www.w3.org/TR/vc-data-model#MALFORMED_VALUE_ERROR",
    "title": "Malformed value",
    "detail": "The issuer has no type."
  }]
}
```

`problemDetails` is optional, and the suite does not check it. A `200` with
`problemDetails` and no `verified` counts as accepted, since problem details
can also be warnings.

The test DIDs are `did:key` identifiers. The credentials use the
`https://www.w3.org/ns/credentials/v2` and
`https://www.w3.org/ns/credentials/examples/v2` contexts. The Recognized
Entities context is not published yet, so the examples context covers its
terms.

### Hosted fixtures

The report site hosts signed test documents that a verifier can fetch, and
that implementers can download to test on their own. They do not expire.

| URL | Document |
|---|---|
| [`fixtures/anchor/recognized-issuers.json`](https://w3c.github.io/vc-recognized-entities-test-suite/fixtures/anchor/recognized-issuers.json) | The test anchor's recognized entity credential. It recognizes the test issuer for the `issue` action. |
| [`fixtures/known-issuer-credential.json`](https://w3c.github.io/vc-recognized-entities-test-suite/fixtures/known-issuer-credential.json) | A credential from the test issuer, whose `recognizedIn` points at the list above. |
| [`fixtures/validators/credential-subject.schema.json`](https://w3c.github.io/vc-recognized-entities-test-suite/fixtures/validators/credential-subject.schema.json) | The JSON Schema credential validator of the list above. |
| [`fixtures/validators/conforming.js`](https://w3c.github.io/vc-recognized-entities-test-suite/fixtures/validators/conforming.js) | A conforming JavaScript credential validator. |

They are in `fixtures/` in this repository, and `scripts/sign-fixtures.mjs`
writes them with the suite's test keys. The tests do not depend on them: every
presentation carries the documents it needs.

## Report

`npm test` writes the interoperability report to `reports/index.html` and
`reports/index.json`, using
[mocha-w3c-interop-reporter](https://github.com/digitalbazaar/mocha-w3c-interop-reporter).

The report uses its own templates in `templates/`, in place of the reporter's
built-in ones. They are loaded by the `test` script (`--require` and the
`metrics` and `matrix` reporter options):

- `templates/metrics.hbs` places each section's results under the
  specification's headings, in the order of its table of contents. A heading
  is shown only when it has results. A new section needs its own slot here,
  or its results appear under "Other Results".
- `templates/matrix.hbs` is the reporter's results table, with a short title
  for each row and the full statement, with its RFC 2119 keywords marked, on
  hover.
- `templates/register-helpers.cjs` holds the Handlebars helpers these
  templates use. The statement text of an at-risk row comes from `recordRow`
  in `tests/helpers.js`.

Two things are still open:

- The custom templates have not yet been checked with
  [canivc](https://canivc.com/), which reads the reports of the VC test
  suites. It needs to be confirmed that it still reads this suite's results.
- Some of these changes, such as the hover text and the keyword marking, may
  belong in the reporter itself, so that other suites can use them without
  their own templates.
