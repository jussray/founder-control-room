import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {classifyCompletedAttempt,deriveRepairHandoff} from './scheduled-failure-classification-outcomes.mjs';
const run={"id":73,"workflow_id":12,"run_attempt":1,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"};
const cases=[
  [
    "known executed test failure",
    {},
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      }
    ],
    true
  ],
  [
    "known lint failure",
    {},
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Lint",
        "steps": [
          {
            "number": 1,
            "name": "Lint",
            "conclusion": "failure"
          }
        ]
      }
    ],
    true
  ],
  [
    "known type failure",
    {},
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Type check",
        "steps": [
          {
            "number": 1,
            "name": "Type check",
            "conclusion": "failure"
          }
        ]
      }
    ],
    true
  ],
  [
    "known failure with downstream required gate",
    {},
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      },
      {
        "id": 2,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Required Gate",
        "steps": [
          {
            "number": 1,
            "name": "Enforce load-bearing CI results",
            "conclusion": "failure"
          }
        ]
      }
    ],
    true
  ],
  [
    "dependency install is not code proof",
    {},
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Install dependencies",
            "conclusion": "failure"
          }
        ]
      }
    ],
    false
  ],
  [
    "unknown job",
    {},
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Unknown",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      }
    ],
    false
  ],
  [
    "mixed cancellation",
    {},
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      },
      {
        "id": 2,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "cancelled",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      }
    ],
    false
  ],
  [
    "mixed skipped",
    {},
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      },
      {
        "id": 2,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "skipped",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      }
    ],
    false
  ],
  [
    "security peer",
    {},
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      },
      {
        "id": 2,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "CodeQL",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      }
    ],
    false
  ],
  [
    "payment peer",
    {},
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      },
      {
        "id": 2,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Payment",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      }
    ],
    false
  ],
  [
    "only required gate",
    {},
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Required Gate",
        "steps": [
          {
            "number": 1,
            "name": "Enforce load-bearing CI results",
            "conclusion": "failure"
          }
        ]
      }
    ],
    false
  ],
  [
    "second attempt",
    {
      "run_attempt": 2
    },
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 2,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      }
    ],
    false
  ],
  [
    "duplicate",
    {},
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      },
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      }
    ],
    false
  ],
  [
    "no jobs",
    {},
    [],
    false
  ],
  [
    "zero step",
    {},
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Test",
        "steps": []
      }
    ],
    false
  ],
  [
    "foreign source",
    {
      "head_repository": {
        "full_name": "other/repo"
      }
    },
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      }
    ],
    false
  ],
  [
    "missing evidence",
    {},
    null,
    false
  ],
  [
    "unrecognized second failed step",
    {},
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          },
          {
            "number": 2,
            "name": "Unexpected failure",
            "conclusion": "failure"
          }
        ]
      }
    ],
    false
  ],
  [
    "successful peer",
    {},
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      },
      {
        "id": 2,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "success",
        "name": "Lint",
        "steps": [
          {
            "number": 1,
            "name": "Lint",
            "conclusion": "success"
          }
        ]
      }
    ],
    true
  ],
  [
    "review-only scheduled event",
    {
      "name": "PR Hygiene",
      "event": "schedule"
    },
    [
      {
        "id": 1,
        "run_id": 73,
        "run_attempt": 1,
        "head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "status": "completed",
        "conclusion": "failure",
        "name": "Test",
        "steps": [
          {
            "number": 1,
            "name": "Run tests",
            "conclusion": "failure"
          }
        ]
      }
    ],
    false
  ]
];
for(const [name,overrides,jobs,expected] of cases)test(name,()=>{const subject={...run,...overrides},page=jobs===null?null:{total_count:jobs.length,jobs},receipt=deriveRepairHandoff(subject,page,classifyCompletedAttempt(subject,page));assert.equal(receipt.proposalEligible,expected);for(const flag of ['mutationAuthorized','retryAuthorized','mergeAuthorized','deployAuthorized'])assert.equal(receipt[flag],false);});
test('repair workflow uses exact readback, preserves held receipts and never directly writes a remote branch',()=>{
 const w=readFileSync(new URL('../.github/workflows/ai-failure-repair.yml',import.meta.url),'utf8');
 assert.match(w,/allowed: \$\{\{ steps\.classification\.outputs\.allowed \}\}/);
 assert.match(w,/readCompletedAttempt/);
 assert.match(w,/receipt\.runAttempt===Number\(process\.env\.FAILED_RUN_ATTEMPT\)/);
 assert.match(w,/Preserve classification receipt even when repair is held/);
 assert.match(w,/if: steps\.classification\.outputs\.allowed == 'true'/);
 assert.match(w,/cmp \.repair\/pre-test\.patch \.repair\/staged\.patch/);
 assert.doesNotMatch(w,/git push|actions\/create-github-app-token|contents:\s*write|actions:\s*write|--log-failed/);
 assert.match(w,/LOCAL_REPAIR_AWAITING_REVIEW/);
});

test('a completed failure cannot queue repair after a newer attempt starts',async()=>{
 const {readCompletedAttempt}=await import('./scheduled-failure-classification-outcomes.mjs');
 const job={id:1,run_id:73,run_attempt:1,head_sha:run.head_sha,status:'completed',conclusion:'failure',name:'Test',steps:[{number:1,name:'Run tests',conclusion:'failure'}]};
 const read=async path=>{
  if(path.endsWith('/branches/main'))return {name:'main',commit:{sha:run.head_sha}};
  if(path.endsWith('/jobs?per_page=100'))return {total_count:1,jobs:[job]};
  if(path.endsWith('/runs/73'))return {...run,run_attempt:2,status:'in_progress',conclusion:null};
  return run;
 };
 const receipt=await readCompletedAttempt({eventRun:run,read});
 assert.equal(receipt.disposition,'superseded-attempt');
 assert.notEqual(receipt.handoff?.proposalEligible,true);
});

test('a rerun starting during evidence collection invalidates the handoff',async()=>{
 const {readCompletedAttempt}=await import('./scheduled-failure-classification-outcomes.mjs');
 const job={id:1,run_id:73,run_attempt:1,head_sha:run.head_sha,status:'completed',conclusion:'failure',name:'Test',steps:[{number:1,name:'Run tests',conclusion:'failure'}]};
 let reads=0;
 const read=async path=>{
  if(path.endsWith('/branches/main'))return {name:'main',commit:{sha:run.head_sha}};
  if(path.endsWith('/jobs?per_page=100'))return {total_count:1,jobs:[job]};
  if(path.endsWith('/runs/73'))return ++reads===1?run:{...run,run_attempt:2,status:'queued',conclusion:null};
  return run;
 };
 const receipt=await readCompletedAttempt({eventRun:run,read});
 assert.equal(receipt.disposition,'superseded-attempt');
 assert.notEqual(receipt.handoff?.proposalEligible,true);
});

const executedTestStep = 'Run tests and capture executed-test JSON';
const coverageGateStep = 'Fail if any discovered Vitest test was skipped, pending, or todo';
const testReportJob = steps => ({id:1,run_id:run.id,run_attempt:run.run_attempt,
 head_sha:run.head_sha,status:'completed',conclusion:'failure',name:'Test',
 steps:steps.map(([name,conclusion],i)=>({number:i+1,name,conclusion}))});
const reportHandoff = (...jobs) => {
 const page={total_count:jobs.length,jobs};
 return deriveRepairHandoff(run,page,classifyCompletedAttempt(run,page));
};

test('current test and reporting failures are attributed separately without authorizing an AI repair',()=>{
 const result=reportHandoff(testReportJob([[executedTestStep,'failure'],[coverageGateStep,'failure']]));
 assert.equal(result.state,'HOLD');
 assert.equal(result.reason,'executed_test_failure_requires_source_review');
 assert.deepEqual(result.failedChecks,[{job:'Test',step:executedTestStep},{job:'Test',step:coverageGateStep}]);
 for(const k of ['proposalEligible','mutationAuthorized','retryAuthorized','mergeAuthorized','deployAuthorized']) assert.equal(result[k],false);
});

test('reporting-only failures do not impersonate failed source tests',()=>{
 const result=reportHandoff(testReportJob([[executedTestStep,'success'],[coverageGateStep,'failure']]));
 assert.equal(result.reason,'test_execution_evidence_requires_review');
 assert.deepEqual(result.failedChecks,[{job:'Test',step:coverageGateStep}]);
 assert.equal(result.proposalEligible,false);
});

test('unknown and duplicated steps never receive test-specific attribution',()=>{
 for(const steps of [
   [[executedTestStep,'failure'],['Unknown test gate','failure']],
   [[executedTestStep,'failure'],[executedTestStep,'failure'],[coverageGateStep,'failure']],
   [[coverageGateStep,'failure']],
   [[coverageGateStep,'failure'],[executedTestStep,'failure']],
 ]) assert.equal(reportHandoff(testReportJob(steps)).reason,'unrecognized_failure_step');
});
