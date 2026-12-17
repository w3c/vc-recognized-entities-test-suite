/*
 * SPDX-License-Identifier: LicenseRef-w3c-3-clause-bsd-license-2008 OR LicenseRef-w3c-test-suite-license-2023
 */

// Helpers for the section files: the report matrix, the verify request, and
// the documents the tests send.

import {
  CREDENTIALS_V2, EXAMPLES_CONTEXT_URL, keyFromLabel, sign, signPresentation
} from './signing.js';
import {expect} from 'chai';
import {it} from 'mocha';
import {LINK} from './normative-links.js';
import {NORMATIVE} from './normative-statements.js';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';

// Where the hosted fixtures are published (see the README, "Hosted
// fixtures"). The anchor's list is hosted there, at ANCHOR_LIST_URL.
export const FIXTURES_URL =
  'https://w3c.github.io/vc-recognized-entities-test-suite/fixtures/';
const ANCHOR_LIST_URL = FIXTURES_URL + 'anchor/recognized-issuers.json';
const CONTEXT = [CREDENTIALS_V2, EXAMPLES_CONTEXT_URL];

const anchorKey = () => keyFromLabel('vc-recognized-entities test anchor');
const issuerKey = () => keyFromLabel('vc-recognized-entities test issuer');
const holderKey = () => keyFromLabel('vc-recognized-entities test holder');

// Report matrix ------------------------------------------------------------

// Marks a section describe as a report matrix, with one column per
// implementation name. Call it as `setupStatementMatrix(this, names)`.
export function setupStatementMatrix(suite, names) {
  suite.report = true;
  suite.matrix = true;
  suite.implemented = [...names];
  suite.notImplemented = [];
  suite.rowLabel = 'Normative statement';
  suite.columnLabel = 'Implementation';
}

// Records a row's statement text for the report. At-risk rows lose their
// cells, so the report reads their text from this registry.
export function recordRow(rowId, statement) {
  globalThis.interopRowText ??= {};
  globalThis.interopRowText[rowId] = statement;
}

// Runs one check. A failure is recorded in failures, not thrown, so the other
// checks in the same test still run. The test fails once, after all checks.
export async function attempt(failures, label, run) {
  try {
    await run();
  } catch(error) {
    failures.push(`${label}: ${error.message}`);
  }
}

// Verify request -----------------------------------------------------------

// POSTs {verifiablePresentation, options} with the given credentials to the
// endpoint URL, and returns the HTTP status and the `verified` value of the
// response body, if it has one. The body has the shape of a VCALM Verify
// Presentation request. The test holder signs the presentation for
// authentication, with a fresh challenge and the endpoint's origin as domain;
// options carries the same two values.
export async function verifyPresentation(endpoint, credentials) {
  const holder = await holderKey();
  const options = {challenge: randomUUID(), domain: new URL(endpoint).origin};
  const verifiablePresentation = await signPresentation({
    '@context': [CREDENTIALS_V2],
    type: ['VerifiablePresentation'],
    holder: holder.did,
    verifiableCredential: credentials
  }, holder, options);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({verifiablePresentation, options})
  });
  // The response body is optional, so one that is not JSON is ignored.
  const result = await response.json().catch(() => null);
  return {status: response.status, verified: result?.verified};
}

// Accepted: 200, unless the body says `verified: false`.
function isAccepted({status, verified}) {
  return status === 200 && verified !== false;
}

// Refused: 400, or 200 with `verified: false` in the body.
function isRefused({status, verified}) {
  return status === 400 || (status === 200 && verified === false);
}

// Statement tests ----------------------------------------------------------

// One test for one statement and one implementation. It fills the report
// cell, skips when the verifier has no endpoint, and runs `checks` with the
// accepts and refuses checks for that endpoint. Each check sends the
// presentation that `documents` builds, and expects it to be accepted or
// refused. A failed check is recorded under its label and the next one runs,
// so the test fails once, with every failed check.
export function statementTest({name, endpoint, rowId}, checks) {
  it(NORMATIVE[rowId], async function() {
    this.test.cell = {columnId: name, rowId, statement: NORMATIVE[rowId]};
    this.test.link = LINK[rowId];
    recordRow(rowId, NORMATIVE[rowId]);
    if(!endpoint) {
      this.test.cell.skipMessage = 'no verifier endpoint configured';
      this.skip();
    }
    const failures = [];
    const sends = (outcome, isExpected) => (label, documents) => attempt(
      failures, label, async () => {
        const reply = await verifyPresentation(endpoint, await documents());
        if(!isExpected(reply)) {
          throw new Error(`expected the presentation to be ${outcome}, got ` +
            `status ${reply.status} and verified ${reply.verified}`);
        }
      });
    await checks({
      accepts: sends('accepted', isAccepted),
      refuses: sends('refused', isRefused)
    });
    expect(failures, 'checks that failed').to.deep.equal([]);
  });
}

// Documents ----------------------------------------------------------------

// The credentials of a presentation: the known issuer credential and the
// anchor's list, with `change` applied to the list.
export function listWith(change = () => {}) {
  return async () =>
    [await knownIssuerCredential(), await anchorListWith(change)];
}

// The same, with `change` applied to the credential instead.
export function credentialWith(change) {
  return async () =>
    [await knownCredentialDocument(change), await anchorListWith()];
}

// The same, with the anchor's list using a JavaScript credential validator
// whose validator code is `code`.
export function listWithValidator(code) {
  return listWith(doc => {
    doc.credentialSubject[0].recognizedTo.credentialValidator =
      javascriptValidator(code);
  });
}

// A JavaScript credential validator (4.4.1) with the validator code `code`,
// embedded as a data: URL.
export function javascriptValidator(code) {
  return {
    type: 'CredentialValidator',
    id: 'data:text/javascript,' + encodeURIComponent(code),
    mediaType: 'text/javascript'
  };
}

// Validator code that conforms to 4.4 and 4.4.1.1: it throws an
// UNRECOGNIZED_OPTION_ERROR for an option it does not know, and otherwise
// finds the credential valid.
export const CONFORMING_VALIDATOR_CODE = `
export default function validate(credential, options) {
  const known = ['chain', 'action', 'evaluationDateTime'];
  for(const name of Object.keys(options)) {
    if(!known.includes(name)) {
      const error = new Error('Unrecognized option "' + name + '".');
      error.type =
        'https://www.w3.org/TR/vc-data-model#UNRECOGNIZED_OPTION_ERROR';
      throw error;
    }
  }
  return {valid: true, errors: [], warnings: []};
}
`;

// The credential validator in the anchor's list `doc`.
export function validatorOf(doc) {
  return doc.credentialSubject[0].recognizedTo.credentialValidator;
}

// A credential validator that the known issuer credential does not satisfy:
// its schema requires a property the credential does not have.
export const unsatisfiedValidator = {
  type: 'CredentialValidator',
  id: 'data:application/schema+json,' + encodeURIComponent(JSON.stringify({
    type: 'object', required: ['notInTheCredential']
  })),
  mediaType: 'application/schema+json'
};

// The known issuer credential: a credential from the recognized test issuer,
// the hosted fixture.
export async function knownIssuerCredential() {
  return JSON.parse(await readFile(new URL(
    '../fixtures/known-issuer-credential.json', import.meta.url), 'utf8'));
}

// The known issuer credential built at run time, with one change applied
// before the test issuer signs it.
export async function knownCredentialDocument(change = () => {}) {
  const issuer = await issuerKey();
  const document = {
    '@context': CONTEXT,
    type: ['VerifiableCredential', 'ExampleCredential'],
    issuer: {id: issuer.did, recognizedIn: {
      id: ANCHOR_LIST_URL, type: 'RecognizedEntityCredential'
    }},
    validFrom: '2025-06-01T00:00:00Z',
    credentialSubject: {id: 'urn:example:subject', name: 'Test Subject'}
  };
  change(document);
  return sign(document, issuer);
}

// The JSON Schema of the anchor's credential validator. It accepts any
// credential that has a credentialSubject.
export const CREDENTIAL_SUBJECT_SCHEMA = {
  type: 'object', required: ['credentialSubject']
};

// The anchor's recognized list for the test issuer, with one change applied
// before the anchor signs it. Its validator accepts any credential that has a
// credentialSubject, so a refusal comes from the change, not the validator.
export async function anchorListWith(change = () => {}) {
  const anchor = await anchorKey();
  const issuer = await issuerKey();
  const schema = CREDENTIAL_SUBJECT_SCHEMA;
  const doc = {
    '@context': CONTEXT,
    id: ANCHOR_LIST_URL,
    type: ['VerifiableCredential', 'RecognizedEntityCredential'],
    issuer: {
      id: anchor.did,
      type: 'RecognizedIssuer',
      name: 'Test Anchor',
      legalName: {'@value': 'Test Anchor Legal Name LLC', '@language': 'en'},
      image: 'data:image/png;base64,iVBORw0KGgo=',
      url: 'https://anchor.example/',
      sameAs: ['https://anchor.example/entities/test-anchor']
    },
    validFrom: '2025-01-01T00:00:00Z',
    credentialSubject: [{
      id: issuer.did,
      type: 'RecognizedEntity',
      name: 'Test Issuer',
      recognizedTo: {
        type: 'RecognizedAction',
        action: 'issue',
        recognizedBy: anchor.did,
        validFrom: '2025-01-01T00:00:00Z',
        credentialValidator: {
          type: 'CredentialValidator',
          id: 'data:application/schema+json,' +
            encodeURIComponent(JSON.stringify(schema)),
          mediaType: 'application/schema+json'
        }
      }
    }]
  };
  change(doc);
  return sign(doc, anchor);
}

// A date and time 30 days from now, with the given zone suffix.
export function runtimeDateTime(suffix = 'Z') {
  const later = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  return later.toISOString().slice(0, 19) + suffix;
}
