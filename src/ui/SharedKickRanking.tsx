import {useEffect,useRef,useState} from "react";
import type {SharedRankingSnapshot} from "../../electron/shared-ranking";
const metric=(value:number|null)=>value===null?"未取得":value.toLocaleString("ja-JP");
export function SharedKickRanking({pageVisible,desktop,recoverVod,recoverChat}:{pageVisible:boolean;desktop:boolean;recoverVod:boolean;recoverChat:boolean}){
  const [snapshot,setSnapshot]=useState<SharedRankingSnapshot|null>(null);
  const [error,setError]=useState(""),[message,setMessage]=useState(""),[query,setQuery]=useState("");
  const [active,setActive]=useState<string[]>([]),[pending,setPending]=useState<string[]>([]);
  const pendingRef=useRef(new Set<string>());
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{
    if(!pageVisible||!desktop||!window.kickRecorder)return;
    const api=window.kickRecorder;let mounted=true;let timer:number|undefined;
    const poll=async()=>{try{const data=await api.getSharedRanking();if(mounted){setSnapshot(data);setError("");}}catch{if(mounted)setError("共通サーバーの取得に失敗しました。再取得待ちです。");}finally{if(mounted)timer=window.setTimeout(poll,61000+Math.random()*14000);}};
    void poll();
    const refreshActive=()=>{setNow(Date.now());void api.listActiveLiveRecordings().then(rows=>{if(mounted)setActive(rows);}).catch(()=>undefined);};
    refreshActive();const statusTimer=window.setInterval(refreshActive,5000);
    return()=>{mounted=false;window.clearTimeout(timer);window.clearInterval(statusTimer);};
  },[pageVisible,desktop]);
  const stale=!snapshot||snapshot.stale||!!error||now-Date.parse(snapshot.fetchedAt)>180000;
  async function record(slug:string,stop:boolean,chase=false){
    const api=window.kickRecorder;if(!api||pendingRef.current.has(slug))return;
    pendingRef.current.add(slug);setPending([...pendingRef.current]);
    try{const actual=await api.listActiveLiveRecordings();
      if(stop){if(actual.includes(slug))await api.stopRecording(slug);}
      else{if(!snapshot||stale||Date.now()-Date.parse(snapshot.fetchedAt)>180000||actual.includes(slug))throw Error("最新のランキングと録画状態を確認してください。");await api.startRecording(slug,undefined,chase,chase&&recoverVod,chase&&recoverVod&&recoverChat);}
      setActive(await api.listActiveLiveRecordings());setMessage(slug+"：録画操作を受け付けました。");
    }catch(e){setMessage(String(e));}finally{pendingRef.current.delete(slug);setPending([...pendingRef.current]);}
  }
  const actions=(slug:string)=><div className="ranking-record-buttons">{active.includes(slug)?<button className="small-action" disabled={pending.includes(slug)} onClick={()=>void record(slug,true)}>■ 録画停止</button>:<><button className="primary-small" disabled={stale||pending.includes(slug)||!desktop} onClick={()=>void record(slug,false)}>● 通常録画</button><button className="small-action chase-recording-button" disabled={stale||pending.includes(slug)||!desktop} onClick={()=>void record(slug,false,true)}>↶ 追っかけ録画</button></>}</div>;
  return <section className="panel kick-ranking">
    <div className="panel-heading"><div><h2>かなちんランキング</h2><p>ホームページと同じ公開サーバーの取得結果。Kick APIキー不要・サーバー掲載順・最大50件。</p></div><span className="count-pill">{snapshot?snapshot.rows.length+"件":"取得待ち"}</span></div>
    <div className="ranking-status-strip"><span>{stale?"更新待ち・前回値":"共通サーバー接続済み"}</span><span>{snapshot?"サーバー取得 "+new Date(snapshot.fetchedAt).toLocaleString("ja-JP"):"未取得"}</span><span>約60〜75秒ごとに更新</span></div>
    {(error||snapshot?.warning)&&<div className="notice" role="alert">{error||snapshot?.warning}</div>}
    {snapshot&&stale&&<div className="notice">データが古い可能性があります。新規録画は最新データ取得まで停止します。</div>}
    {message&&<p role="status">{message}</p>}
    {!!active.length&&<div className="ranking-active"><strong>現在録画中</strong>{active.map(slug=><div key={slug}><span>{slug}</span>{actions(slug)}</div>)}</div>}
    <div className="ranking-toolbar"><input aria-label="配信検索" placeholder="配信者・タイトル検索" value={query} onChange={e=>setQuery(e.target.value)}/></div>
    {snapshot?.rows.map((row,index)=>({row,index})).filter(({row})=>(row.name+" "+row.slug+" "+row.title).toLowerCase().includes(query.toLowerCase())).map(({row,index})=><article className="panel" key={row.slug}>
      <div className="ranking-card-stream"><strong className="ranking-rank">{index+1}</strong><div className="ranking-thumb">{row.thumbnail?<img src={row.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<span className="ranking-thumb-placeholder">LIVE</span>}</div><div className="ranking-card-identity"><button className="ranking-name" onClick={()=>void window.kickRecorder?.openKickProfile(row.slug).catch(e=>setMessage(String(e)))}>{row.name}</button><div className="ranking-title">{row.title}</div><small>{row.startedAt?"開始 "+new Date(row.startedAt).toLocaleString("ja-JP"):"開始時刻未取得"}</small></div></div>
      <div className="ranking-status-strip">{[["同接",row.viewers],["増加",row.growth],["コメント",row.comments],["アクティブ",row.active],["KICKs",row.kicks],["受信ギフトサブ",row.giftSubs],["総合勢い",row.momentum]].map(([name,value])=><span key={String(name)}>{name} {metric(value as number|null)}</span>)}</div>{actions(row.slug)}
    </article>)}
    {snapshot?.rows.length===0&&<p>現在、掲載中の配信がありません。</p>}
    <p className="ranking-caption">未取得値は0に置き換えません。集計期間・順位計算は公開サーバーの仕様に従います。表示順は公開APIの掲載順で、サイト側の追加計算は未反映です。</p>
  </section>;
}
