import { describe, test, expect, mock } from 'bun:test';
const rows = Array.from({length:5},(_,i)=>({id:String(i)}));
let offsets: number[] = [];
let fail = false;
mock.module('@/integrations/supabase/client',()=>({supabase:{from:()=>({offset:0,select(){return this;},order(){return this;},eq(){return this;},range(start:number){this.offset=start;return this;},then(resolve:any){offsets.push(this.offset);return Promise.resolve(fail && this.offset===2 ? {data:null,error:{message:'Read failed'}} : {data:rows.slice(this.offset,this.offset+2),error:null}).then(resolve);}})}}));
const {adminRecords}=await import('./adminRecords');
describe('complete admin record reads',()=>{
 test('short responses do not truncate the consolidated list',async()=>{offsets=[];fail=false;expect(await adminRecords('jobs')).toEqual(rows);expect(offsets).toEqual([0,2,4,5]);});
 test('a failed next page cannot look like a complete list',async()=>{offsets=[];fail=true;await expect(adminRecords('jobs')).rejects.toThrow('Read failed');});
});
