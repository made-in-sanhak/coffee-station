process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');

test('배포 원격 스크립트는 결제 설정 검사 실패 시 성공을 반환하지 않는다', () => {
  const workflow = readFileSync(join(__dirname, '../../.github/workflows/deploy-backend.yml'), 'utf8').replace(/\r\n/g, '\n');
  const remote = workflow.split("<<'REMOTE'\n")[1].split('\n          REMOTE')[0]
    .split('\n').map(line => line.slice(10)).join('\n');
  const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
  for (const code of [0, 1]) {
    const result = spawnSync(bash, ['-c', `
      cd(){ :; }; sudo(){ :; }; sleep(){ :; };
      curl(){ printf '%s' '{"db":"ok"}'; };
      docker(){
        case "$*" in
          *check-payment.cjs*) echo CHECK_PAYMENT; return ${code};;
          *) return 0;;
        esac
      };
      ${remote}
    `], { encoding: 'utf8' });
    assert.equal(result.status, code, result.stderr);
    assert.match(result.stdout, /CHECK_PAYMENT/);
    assert.equal(result.stdout.includes('HEALTHY'), code === 0);
  }
  assert.ok(workflow.indexOf('if [ "$st" != "Success" ]') < workflow.indexOf('aws elbv2 register-targets'));
});
