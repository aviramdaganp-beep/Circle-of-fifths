import React, { useEffect, useRef, useState } from "react";
import * as Tone from "tone";
import "./secondary.css";

const LETTERS=["C","D","E","F","G","A","B"];
const NAT={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const KEYS=["C","G","D","A","E","B","F#","Db","Ab","Eb","Bb","F"];
const mod=n=>((n%12)+12)%12;
const pc=s=>mod(NAT[s[0]]+[...s.slice(1)].reduce((n,a)=>n+(a==="#"?1:-1),0));
const pretty=s=>s.replaceAll("#","♯").replaceAll("b","♭");
function degree(root,steps,semitones){
  const letter=LETTERS[(LETTERS.indexOf(root[0])+steps)%7];
  let diff=mod(pc(root)+semitones-NAT[letter]);if(diff>6)diff-=12;
  return letter+(diff>0?"#".repeat(diff):"b".repeat(-diff));
}
const SUFFIX={major:"",minor:"m",m7:"m7",half:"m7♭5",dom:"7"};
const QUALITY={major:"מז׳ור",minor:"מינור",m7:"מינור 7",half:"חצי־מוקטן",dom:"דומיננטה 7"};
const INTERVALS={major:[0,4,7],minor:[0,3,7],m7:[0,3,7,10],half:[0,3,6,10],dom:[0,4,7,10]};
const chordName=n=>pretty(n.root)+SUFFIX[n.quality];
const isMinor=n=>["minor","m7","half"].includes(n.quality);
const childrenOf=(target,id)=>[
  {id:id+".ii",root:degree(target.root,1,2),quality:isMinor(target)?"half":"m7",role:"ii",target},
  {id:id+".v",root:degree(target.root,4,7),quality:"dom",role:"v",target}
];
const numeral=n=>n.role==="ii"?(n.quality==="half"?"iiø7":"ii7"):n.role==="v"?"V7":n.quality==="minor"?"i":"I";
const pitchName=(root,iv)=>{
  const step={0:0,3:2,4:2,6:4,7:4,10:6}[iv];
  return pretty(degree(root,step,iv));
};
function Bubble({node,opened,onToggle,selected}){
  const expandable=node.role!=="i";
  return <button type="button" className={"sh-bubble sh-"+node.role+(opened?" sh-open":"")+(selected?" sh-selected":"")}
    aria-label={expandable?(opened?"סגור":"פתח")+" מהלך אל "+chordName(node):"טוניקה "+chordName(node)}
    aria-expanded={expandable?opened:undefined} onClick={()=>expandable&&onToggle(node)}
    disabled={!expandable}>
    <span className="sh-rn" dir="ltr">{numeral(node)}</span>
    <strong dir="ltr">{chordName(node)}</strong>
    {opened&&<span className="sh-local" dir="ltr">{isMinor(node)?"i":"I"}<span dir="rtl"> מקומי</span>{node.quality==="half"?"*":""}</span>}
    {expandable&&<span className="sh-expand" aria-hidden="true">{opened?"−":"+"}</span>}
  </button>;
}
function Branch({node,expanded,onToggle,selected}){
  const open=expanded.has(node.id);
  return <div className="sh-branch">
    {open&&<div className="sh-reveal">
      <div className="sh-branch-row">
        {childrenOf(node,node.id).map((child,i)=><React.Fragment key={child.id}>
          {i===1&&<span className="sh-arrow" aria-hidden="true">→</span>}
          <Branch node={child} expanded={expanded} onToggle={onToggle} selected={selected}/>
        </React.Fragment>)}
      </div>
      <svg className="sh-connect" viewBox="0 0 100 48" preserveAspectRatio="none" aria-hidden="true">
        <path d="M 23 0 C 23 22, 50 22, 50 45" stroke="#e8c93d" strokeDasharray="3 4" opacity=".55"/>
        <path d="M 77 0 C 77 22, 50 22, 50 45" stroke="#4a8fe8"/>
        <path d="M 47 38 L 50 45 L 53 38" stroke="#4a8fe8"/>
      </svg>
    </div>}
    <Bubble node={node} opened={open} onToggle={onToggle} selected={selected===node.id}/>
  </div>;
}
export default function SecondaryHarmony(){
  const [key,setKey]=useState("G"),[minor,setMinor]=useState(false),[expanded,setExpanded]=useState(new Set()),[focus,setFocus]=useState(null),[playing,setPlaying]=useState(false);
  const synth=useRef(null),timer=useRef(null),generation=useRef(0);
  const target={id:"home",root:key,quality:minor?"minor":"major",role:"i"};
  const primary=[...childrenOf(target,"home"),target];
  const current=focus||target;
  const example=[...childrenOf(current,current.id),current];
  function stop(){
    generation.current++;if(timer.current)clearTimeout(timer.current);timer.current=null;
    if(synth.current)try{synth.current.releaseAll();}catch{}
    setPlaying(false);
  }
  useEffect(()=>()=>{generation.current++;clearTimeout(timer.current);synth.current?.dispose();},[]);
  function reset(nextKey,nextMinor){
    stop();setKey(nextKey);setMinor(nextMinor);setExpanded(new Set());setFocus(null);
  }
  function toggle(node){
    stop();
    if(expanded.has(node.id)){
      setExpanded(prev=>new Set([...prev].filter(id=>id!==node.id&&!id.startsWith(node.id+"."))));
      setFocus(prev=>prev&&(prev.id===node.id||prev.id.startsWith(node.id+"."))?null:prev);
    }else{
      setExpanded(prev=>new Set([...prev,node.id]));setFocus(node);
    }
  }
  async function play(){
    if(playing){stop();return;}
    const token=++generation.current;
    try{
      await Tone.start();if(token!==generation.current)return;
      if(!synth.current)synth.current=new Tone.PolySynth(Tone.Synth,{oscillator:{type:"triangle"},envelope:{attack:.015,decay:.2,sustain:.55,release:.45},volume:-12}).toDestination();
      setPlaying(true);
      let i=0;
      const tick=()=>{
        if(token!==generation.current)return;
        if(i>=example.length){setPlaying(false);timer.current=null;return;}
        const n=example[i++],root=48+pc(n.root);
        const notes=INTERVALS[n.quality].map(iv=>Tone.Frequency(root+iv,"midi").toNote());
        synth.current.triggerAttackRelease(notes,1.0);
        timer.current=setTimeout(tick,1250);
      };tick();
    }catch(e){setPlaying(false);console.error(e);}
  }
  return <main dir="rtl" className="sh-page">
    <header className="sh-header">
      <div className="sh-eyebrow">הרמוניה פונקציונלית</div>
      <h1>II–V–I שניוני</h1>
      <p>כל אקורד יכול להפוך לרגע לנקודת היעד של מהלך חדש.</p>
    </header>
    <section className="sh-controls" aria-label="בחירת סולם">
      <span>סולם ראשי</span>
      <div className="sh-keys" dir="ltr">{KEYS.map(k=><button key={k} type="button" aria-pressed={key===k} onClick={()=>reset(k,minor)}>{pretty(k)}</button>)}</div>
      <div className="sh-mode"><button aria-pressed={!minor} onClick={()=>reset(key,false)}>מז׳ור</button><button aria-pressed={minor} onClick={()=>reset(key,true)}>מינור</button></div>
    </section>
    <section className="sh-workspace" aria-label="עץ מהלכים שניוניים">
      <div className="sh-workbar"><span>לחץ על בועה צהובה או כחולה כדי לפתוח מהלך מעליה</span><button className="sh-reset" onClick={()=>reset(key,minor)} disabled={!expanded.size}>אפס עץ</button></div>
      <div className="sh-scroll" dir="ltr">
        <div className="sh-tree">
          <div className="sh-main-row">
            {primary.map((node,i)=><React.Fragment key={node.id}>
              {i>0&&<span className="sh-arrow sh-main-arrow" aria-hidden="true">→</span>}
              <Branch node={node} expanded={expanded} onToggle={toggle} selected={focus?.id}/>
            </React.Fragment>)}
          </div>
          <div className="sh-baseline" dir="rtl"><span/>המהלך הראשי · <b dir="ltr">{pretty(key)} {minor?"minor":"major"}</b><span/></div>
        </div>
      </div>
      <div className="sh-legend"><span><i className="sh-dot sh-dot-ii"/>הכנה</span><span><i className="sh-dot sh-dot-v"/>מתח</span><span><i className="sh-dot sh-dot-i"/>פתרון</span></div>
    </section>
    <section className="sh-info" aria-live="polite">
      <div className="sh-info-head">
        <div><div className="sh-eyebrow">{focus?"המהלך המקומי":"המהלך הראשי"}</div><h2>יעד: <b dir="ltr">{chordName(current)}</b> <span>· {QUALITY[current.quality]}</span></h2></div>
        <button className="sh-play" onClick={play}>{playing?"■ עצור":"▶ נגן מהלך"}</button>
      </div>
      <div className="sh-example" dir="ltr">{example.map((n,i)=><React.Fragment key={i}>
        {i>0&&<span className="sh-example-arrow">→</span>}
        <div className={"sh-example-chord sh-example-"+(i===0?"ii":i===1?"v":"i")}><small>{i===0?numeral(n):i===1?"V7":isMinor(current)?"i":"I"}{i===2&&current.quality==="half"?"*":""}</small><b>{chordName(n)}</b><span>{INTERVALS[n.quality].map(iv=>pitchName(n.root,iv)).join(" · ")}</span></div>
      </React.Fragment>)}</div>
      <p>{current.quality==="half"?"* אקורד חצי־מוקטן אינו טוניקה מינורית יציבה. כאן מוצגת הכנה לפי מינור מקביל לשורש היעד; זו אינה טוניקיזציה רגילה.":isMinor(current)?"היעד מינורי, לכן דרגה שנייה חצי־מוקטנת (iiø7) מכינה דומיננטה מז׳ורית עם ספטימה, שמובילה אל היעד.":"היעד בעל טרצה גדולה, לכן דרגה שנייה מינורית עם ספטימה (ii7) מכינה את הדומיננטה המקומית."}
      {current.quality==="dom"&&" היעד עצמו נשאר אקורד דומיננטי במערכת הראשית."}</p>
      {focus&&<p className="sh-tip">אותו אקורד שומר על תפקידו במהלך שמתחתיו, ובמקביל משמש יעד מקומי למהלך שמעליו.</p>}
    </section>
  </main>;
}
