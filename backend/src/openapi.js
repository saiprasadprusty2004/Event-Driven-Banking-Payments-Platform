const ref = name => ({ $ref:`#/components/schemas/${name}` });
const string = {type:'string'}, id = {type:'string',format:'uuid'}, number = {type:'number'}, date = {type:'string',format:'date-time'};
const object = (properties,required = []) => ({type:'object',properties,required});
const array = items => ({type:'array',items});
const schemas = {
  User:object({id,email:{...string,format:'email'},fullName:string,role:{enum:['CUSTOMER','ADMIN']}},['id','email','fullName','role']),
  Auth:object({accessToken:string,user:ref('User')},['accessToken','user']),
  Register:object({fullName:{...string,maxLength:120},email:{...string,format:'email'},password:{...string,minLength:10,maxLength:72}},['fullName','email','password']),
  Login:object({email:{...string,format:'email'},password:string},['email','password']),
  Account:object({id,accountNumber:string,accountType:string,currency:{enum:['INR']},balance:number}),
  Beneficiary:object({id,nickname:string,accountNumber:string,destinationAccountId:id,createdAt:date}),
  NewBeneficiary:object({nickname:{...string,maxLength:80},accountNumber:{...string,maxLength:20}},['nickname','accountNumber']),
  Rename:object({nickname:{...string,maxLength:80}},['nickname']),
  TransferCommand:object({sourceAccountId:id,beneficiaryId:id,amount:{type:'number',minimum:0.01,multipleOf:0.01},reference:{...string,maxLength:140}},['sourceAccountId','beneficiaryId','amount']),
  Transfer:object({id,sourceAccountId:id,destinationAccountId:id,beneficiaryId:id,amount:number,currency:string,reference:string,status:{enum:['COMPLETED','REJECTED']},rejectionReason:string,createdAt:date,completedAt:date,idempotentReplay:{type:'boolean'}}),
  Notification:object({id,userId:id,title:string,message:string,readAt:date,createdAt:date}),
  Rule:object({type:string,enabled:{type:'boolean'},threshold:number,windowMinutes:{type:'integer',nullable:true},description:string,updatedAt:date}),
  RuleUpdate:object({enabled:{type:'boolean'},threshold:{type:'number',minimum:0},windowMinutes:{type:'integer',minimum:1,nullable:true}},['enabled','threshold']),
  Problem:object({type:string,title:string,status:{type:'integer'},detail:string,instance:string}),
};
const paging = [{in:'query',name:'page',schema:{type:'integer',minimum:0,default:0}},{in:'query',name:'size',schema:{type:'integer',minimum:1,maximum:100,default:20}}];
const paged = item => object({content:array(item),page:{type:'integer'},size:{type:'integer'},totalElements:{type:'integer'},totalPages:{type:'integer'}});
const paths = {};
function route(path,method,summary,response,body,parameters = [],publicRoute = false) {
  const status = response ? '200':'204';
  paths[path] ??= {};
  paths[path][method] = {summary,tags:[path.split('/')[1]],...(publicRoute ? {security:[]} : {}),parameters,
    ...(body ? {requestBody:{required:true,content:{'application/json':{schema:body}}}}:{}),
    responses:{[status]:{description:'Success',...(response ? {content:{'application/json':{schema:response}}}:{})},
      default:{description:'Problem response',content:{'application/problem+json':{schema:ref('Problem')}}}}};
}
route('/auth/register','post','Register a customer and savings account',ref('Auth'),ref('Register'),[],true);
route('/auth/login','post','Sign in and set refresh cookie',ref('Auth'),ref('Login'),[],true);
route('/auth/refresh','post','Rotate the HttpOnly refresh cookie',ref('Auth'),null,[],true);
route('/auth/logout','post','Revoke refresh cookie',null,null,[],true);
route('/auth/me','get','Current user',ref('User'));
route('/accounts','get','Your accounts',array(ref('Account')));
route('/beneficiaries','get','Active beneficiaries',array(ref('Beneficiary')));
route('/beneficiaries','post','Add a beneficiary',ref('Beneficiary'),ref('NewBeneficiary'));
const idParam = [{in:'path',name:'id',required:true,schema:id}];
route('/beneficiaries/{id}','put','Rename a beneficiary',ref('Beneficiary'),ref('Rename'),idParam);
route('/beneficiaries/{id}','delete','Soft-delete a beneficiary',null,null,idParam);
route('/transfers','get','Your transfer history',paged(ref('Transfer')),null,paging);
route('/transfers','post','Submit an idempotent transfer',ref('Transfer'),ref('TransferCommand'),[{in:'header',name:'Idempotency-Key',required:true,schema:{type:'string',minLength:8,maxLength:120}}]);
route('/transfers/{id}','get','Your transfer',ref('Transfer'),null,idParam);
route('/notifications','get','Your notifications',array(ref('Notification')));
route('/notifications/{id}/read','patch','Mark notification read',null,null,idParam);
route('/admin/fraud-rules','get','Fraud rules (ADMIN)',array(ref('Rule')));
route('/admin/fraud-rules/{type}','put','Update fraud rule (ADMIN)',ref('Rule'),ref('RuleUpdate'),[{in:'path',name:'type',required:true,schema:{enum:['MAX_AMOUNT','VELOCITY_COUNT','DAILY_TOTAL','MIN_BENEFICIARY_AGE_MINUTES']}}]);
for (const name of ['fraud-decisions','audit-events','outbox','dead-letters']) route(`/admin/${name}`,'get',`${name} (ADMIN)`,paged({type:'object'}),null,paging);
for (const name of ['outbox','dead-letters']) route(`/admin/${name}/{id}/retry`,'post',`Retry ${name} (ADMIN)`,null,null,idParam);
route('/admin/summary','get','Event delivery summary (ADMIN)',object({failedOutboxEvents:{type:'integer'},deadLetterEvents:{type:'integer'}}));
export const openApi = {openapi:'3.0.3',info:{title:'Banking Platform API',version:'1.0.0',description:'INR accounts, internal transfers, ledger, fraud and Kafka event operations'},
  servers:[{url:'/api/v1'}],security:[{bearerAuth:[]}],components:{securitySchemes:{bearerAuth:{type:'http',scheme:'bearer',bearerFormat:'JWT'}},schemas},paths};
