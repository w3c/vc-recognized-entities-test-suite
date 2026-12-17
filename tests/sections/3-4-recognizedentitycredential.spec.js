/*
 * SPDX-License-Identifier: LicenseRef-w3c-3-clause-bsd-license-2008 OR LicenseRef-w3c-test-suite-license-2023
 */

// Each statement is one test per implementation (see statementTest in
// ../helpers.js). The test sends signed presentations to the verifier's
// endpoint (see the README, "The verify endpoint"): the conforming
// presentation must be accepted, and each presentation that breaks a rule
// must be refused.

import {listWith, setupStatementMatrix, statementTest} from '../helpers.js';
import {describe} from 'mocha';
import {filterByTag} from 'vc-test-suite-implementations';

// Verifiers tagged for this suite. Each one gets its own describe below.
const tag = 'recognized-entities';
const {match: verifierImplementations} = filterByTag(
  {tags: [tag], property: 'vpVerifiers'});

describe('3.4 RecognizedEntityCredential', function() {
  setupStatementMatrix(this, verifierImplementations.keys());

  for(const name of verifierImplementations.keys()) {
    // The endpoint field on this implementation's tagged vpVerifiers entry.
    // Without it, the tests are skipped.
    const endpoint = verifierImplementations.get(name).settings.vpVerifiers
      .find(v => v.tags?.includes(tag))?.endpoint;
    describe(name, function() {
      // A verifiable credential without an issuer does not conform to the
      // Verifiable Credentials Data Model.
      statementTest({
        name, endpoint, rowId: '3-4-recognizedentitycredential-1'
      }, async ({accepts, refuses}) => {
        await accepts('the conforming presentation', listWith());
        await refuses('3.4 (1): issuer deleted', listWith(doc => {
          delete doc.issuer;
        }));
      });
      statementTest({
        name, endpoint, rowId: '3-4-recognizedentitycredential-3'
      }, async ({accepts, refuses}) => {
        await accepts('the conforming presentation', listWith());
        await refuses('3.4 (3): type without RecognizedEntityCredential',
          listWith(doc => {
            doc.type = ['VerifiableCredential'];
          }));
      });
    });
  }
});
