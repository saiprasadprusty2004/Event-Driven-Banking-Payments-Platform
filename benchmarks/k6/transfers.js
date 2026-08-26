import http from 'k6/http'
import { check, sleep } from 'k6'
import exec from 'k6/execution'

const vus=Number(__ENV.VUS||50)
const duration=__ENV.DURATION||'30s'
const scenario=__ENV.SCENARIO||'normal'
export const options={scenarios:{transfers:{executor:'constant-vus',vus,duration}},thresholds:{http_req_failed:['rate<0.01'],http_req_duration:['p(95)<1000']}}

export function setup(){
  const login=http.post(`${__ENV.BASE_URL||'http://localhost:8080'}/api/v1/auth/login`,JSON.stringify({email:__ENV.EMAIL||'customer@bank.local',password:__ENV.PASSWORD||'Customer@123'}),{headers:{'Content-Type':'application/json'}})
  check(login,{'login succeeds':r=>r.status===200});const token=login.json('accessToken');const headers={Authorization:`Bearer ${token}`}
  const accounts=http.get(`${__ENV.BASE_URL||'http://localhost:8080'}/api/v1/accounts`,{headers}).json()
  const beneficiaries=http.get(`${__ENV.BASE_URL||'http://localhost:8080'}/api/v1/beneficiaries`,{headers}).json()
  return {token,accountId:accounts[0].id,beneficiaryId:beneficiaries[0].id}
}

export default function(data){
  const base=__ENV.BASE_URL||'http://localhost:8080';const duplicate=scenario==='duplicate';const amount=scenario==='insufficient'?Number(__ENV.INSUFFICIENT_AMOUNT||999999):1
  const key=duplicate?`duplicate-vu-${exec.vu.idInTest}`:`${scenario}-${exec.vu.idInTest}-${exec.scenario.iterationInTest}-${Date.now()}`
  const response=http.post(`${base}/api/v1/transfers`,JSON.stringify({sourceAccountId:data.accountId,beneficiaryId:data.beneficiaryId,amount,reference:`k6 ${scenario}`}),{headers:{'Content-Type':'application/json',Authorization:`Bearer ${data.token}`,'Idempotency-Key':key},tags:{scenario}})
  check(response,{'business response':r=>[200,400,409,429].includes(r.status),'no server failure':r=>r.status<500});sleep(.05)
}

function metric(data,name,field){return data.metrics[name]?.values?.[field]??0}
export function handleSummary(data){
  const mode=__ENV.PROCESSING_MODE||'async';const markdown=`# Benchmark result\n\n> Measured result — not a resume claim until this file comes from a controlled run.\n\n- Timestamp: ${new Date().toISOString()}\n- Scenario: ${scenario}\n- Processing mode: ${mode}\n- Virtual users: ${vus}\n- Duration: ${duration}\n- Requests: ${metric(data,'http_reqs','count')}\n- Failure rate: ${(metric(data,'http_req_failed','rate')*100).toFixed(3)}%\n- Mean latency: ${metric(data,'http_req_duration','avg').toFixed(2)} ms\n- p95 latency: ${metric(data,'http_req_duration','p(95)').toFixed(2)} ms\n- p99 latency: ${metric(data,'http_req_duration','p(99)').toFixed(2)} ms\n\nThe ledger and event-processing invariants must also be checked through the API/database verification tests before publishing reliability claims.\n`
  return {'benchmarks/results/summary.json':JSON.stringify(data,null,2),'benchmarks/results/report.md':markdown,stdout:markdown}
}
