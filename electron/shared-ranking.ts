// Public read-only endpoint. No Kick credentials, cookies or user-selected URLs.
export const SHARED_RANKING_URL = "https://kane-nao.tail7d733c.ts.net/api/rankings/compact";
export const SHARED_REFRESH_MS = 60000;
const MAX_BYTES = 1024 * 1024;
export type SharedRankingRow = {slug:string;name:string;title:string;viewers:number;thumbnail:string|null;startedAt:string|null;growth:number|null;comments:number|null;active:number|null;kicks:number|null;giftSubs:number|null;momentum:number|null};
export type SharedRankingSnapshot = {fetchedAt:string;stale:boolean;rows:SharedRankingRow[];warning:string|null};
const object = (v:unknown):Record<string,unknown> => v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const string = (v:unknown,max=300) => typeof v==="string"?v.trim().slice(0,max):"";
const count = (v:unknown) => typeof v==="number"&&Number.isSafeInteger(v)&&v>=0?v:null;
const finite = (v:unknown) => typeof v==="number"&&Number.isFinite(v)?v:null;
const date = (v:unknown) => typeof v==="string"&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
function thumbnail(v:unknown):string|null {
  try {const u=new URL(string(v,2000));return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&(u.hostname==="kick.com"||u.hostname.endsWith(".kick.com"))?u.href:null;}catch{return null;}
}
export function parseSharedRanking(value:unknown,now=Date.now()):SharedRankingSnapshot {
  const root=object(value),fetchedAt=date(root.kickFetchedAt);
  if(root.status!=="OK"||root.server!=="LIVE Ranking Server"||!Array.isArray(root.kick)||!fetchedAt||Date.parse(fetchedAt)>now+60000||typeof root.kickStale!=="boolean")throw Error("共通ランキングの応答形式が不正です。");
  const rows:SharedRankingRow[]=[];const seen=new Set<string>();
  for(const value of root.kick){
    const row=object(value),slug=string(row.id,100).toLowerCase(),viewers=count(row.viewers);
    if(!/^[a-z0-9_-]{1,40}$/.test(slug)||viewers===null||seen.has(slug))continue;
    seen.add(slug);
    rows.push({slug,name:string(row.name,100)||slug,title:string(row.title)||"タイトルなし",viewers,thumbnail:thumbnail(row.thumbnail),startedAt:date(row.startedAt),growth:finite(row.viewerIncrease),comments:count(row.receivedComments),active:count(row.activeUsers),kicks:count(row.kicksGift),giftSubs:count(row.giftedSubscriptionsReceived),momentum:finite(row.momentum)});
    if(rows.length===50)break;
  }
  if(root.kick.length&&!rows.length)throw Error("共通ランキングの配信データが不正です。");
  return {fetchedAt,stale:root.kickStale||now-Date.parse(fetchedAt)>180000,rows,warning:null};
}
export class SharedRankingClient {
  private last:SharedRankingSnapshot|null=null;
  private inflight:Promise<SharedRankingSnapshot>|null=null;
  private next=0;
  private warning:string|null=null;
  constructor(private readonly request:typeof fetch=fetch){}
  get():Promise<SharedRankingSnapshot>{
    if(this.inflight)return this.inflight;
    if(Date.now()<this.next){
      return this.last?Promise.resolve(this.current()):Promise.reject(Error(this.warning??"共通ランキング再取得待ち"));
    }
    this.inflight=this.load().finally(()=>{this.next=Date.now()+SHARED_REFRESH_MS;this.inflight=null;});
    return this.inflight;
  }
  private current():SharedRankingSnapshot{
    const last=this.last!;
    return {...last,stale:last.stale||Date.now()-Date.parse(last.fetchedAt)>180000||this.warning!==null,warning:this.warning};
  }
  private async load():Promise<SharedRankingSnapshot>{
    try{
      const response=await this.request(SHARED_RANKING_URL,{method:"GET",redirect:"error",credentials:"omit",headers:{Accept:"application/json"},signal:AbortSignal.timeout(12000)});
      if(!response.ok||!response.headers.get("content-type")?.toLowerCase().includes("application/json")||!response.body)throw Error("共通ランキングの取得に失敗しました。");
      const reader=response.body.getReader(),decoder=new TextDecoder();let size=0,body="";
      try{for(;;){const result=await reader.read();if(result.done)break;size+=result.value.byteLength;if(size>MAX_BYTES)throw Error("共通ランキングの応答が上限を超えました。");body+=decoder.decode(result.value,{stream:true});}body+=decoder.decode();}
      finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
      const incoming=parseSharedRanking(JSON.parse(body));
      if(this.last&&Date.parse(incoming.fetchedAt)<Date.parse(this.last.fetchedAt))throw Error("古いランキング応答を拒否しました。");
      this.last=incoming;this.warning=null;return this.current();
    }catch{this.warning="共通サーバーに接続できません。再取得待ちです。";if(this.last)return this.current();throw Error(this.warning);}
  }
}
