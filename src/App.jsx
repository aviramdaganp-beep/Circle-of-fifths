import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import * as Tone from "tone";

const KEYS = [
  { id:'C', pc:0, display:'C', spelling:'natural' },
  { id:'G', pc:7, display:'G', spelling:'sharp' },
  { id:'D', pc:2, display:'D', spelling:'sharp' },
  { id:'A', pc:9, display:'A', spelling:'sharp' },
  { id:'E', pc:4, display:'E', spelling:'sharp' },
  { id:'B', pc:11, display:'B', spelling:'sharp' },
  { id:'F#', pc:6, display:'F♯', spelling:'sharp' },
  { id:'Db', pc:1, display:'D♭', spelling:'flat' },
  { id:'Ab', pc:8, display:'A♭', spelling:'flat' },
  { id:'Eb', pc:3, display:'E♭', spelling:'flat' },
  { id:'Bb', pc:10, display:'B♭', spelling:'flat' },
  { id:'F', pc:5, display:'F', spelling:'flat' },
];
const NOTES = KEYS.map(k=>k.id), DISPLAY=KEYS.map(k=>k.display);
const NOTE_PC=Object.fromEntries(KEYS.map(k=>[k.id,k.pc])), N=KEYS.length;
const NAMES_SHARP=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const NAMES_FLAT=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
function midiToNoteName(midi,spelling='sharp'){return (spelling==='flat'?NAMES_FLAT:NAMES_SHARP)[midi%12];}
function midiToTone(midi){return ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][midi%12]+(Math.floor(midi/12)-1);}
function chordIntervals(role){
  if(role==='tonic'||role==='iv')return [0,4,7];
  if(role==='dom'||role==='secdom')return [0,4,7,10];
  if(role==='subdom')return [0,3,7,10];
  return [0,4,7];
}
const funcRNGlobal={tonic:{base:'I'},dom:{base:'V',figures:['7']},subdom:{base:'II',figures:['7']},iv:{base:'IV'},secdom:{base:'V/V'}};
const ROLE_EXPLAIN={subdom:'הכנה — בונה תנועה לקראת המתח.',iv:'הכנה — בונה תנועה לקראת המתח.',dom:'מתח — מבקש פתרון לטוניקה.',secdom:'מתח זמני — מכוון לאקורד הבא בשרשרת.',tonic:'פתרון — נקודת המנוחה והבית.'};
const SUBV_EXPLAIN='תחליף טריטוני — דומיננטה במרחק טריטון, פותרת בחצי טון יורד.';
function buildChords(mode,t,chainDepth){
  const d=(t+1)%N,s=(t+2)%N,iv=(t-1+N)%N;
  if(mode==='ii-v-i')return [
    {root:NOTES[s],role:'subdom',name:DISPLAY[s]+'m⁷',func:'II⁷',idx:s},
    {root:NOTES[d],role:'dom',name:DISPLAY[d]+'⁷',func:'V⁷',idx:d},
    {root:NOTES[t],role:'tonic',name:DISPLAY[t],func:'I',idx:t},
  ];
  if(mode==='iv-v-i')return [
    {root:NOTES[iv],role:'iv',name:DISPLAY[iv],func:'IV',idx:iv},
    {root:NOTES[d],role:'dom',name:DISPLAY[d]+'⁷',func:'V⁷',idx:d},
    {root:NOTES[t],role:'tonic',name:DISPLAY[t],func:'I',idx:t},
  ];
  const chords=[];
  for(let step=chainDepth;step>=0;step--){
    const idx=(t+step)%N;
    if(step===0)chords.push({root:NOTES[idx],role:'tonic',name:DISPLAY[idx],func:'I',idx});
    else if(step===1)chords.push({root:NOTES[idx],role:'dom',name:DISPLAY[idx]+'⁷',func:'V⁷',idx});
    else chords.push({root:NOTES[idx],role:'secdom',name:DISPLAY[idx]+'⁷',func:'V/V',idx});
  }
  return chords;
}
const START_MIDI=48,END_MIDI=72;
function applyInversion(pitches,inv){let p=[...pitches];for(let i=0;i<inv;i++){p[0]+=12;p.sort((a,b)=>a-b);}return p;}
function voiceLead(prevPitches,nextRoot,nextRole){
  const intervals=chordIntervals(nextRole),prevMid=prevPitches.reduce((a,b)=>a+b,0)/prevPitches.length,pc=NOTE_PC[nextRoot];
  let rootOct=Math.round((prevMid-pc)/12)*12+pc;
  let cands=intervals.map(iv=>rootOct+iv);
  return cands.map(c=>{const d=c-prevMid;if(d>6)return c-12;if(d<-6)return c+12;return c;}).sort((a,b)=>a-b);
}
function nearestTo(pc,ref){
  const mod=((pc%12)+12)%12,refMod=((ref%12)+12)%12;
  let p=ref+((mod-refMod+12)%12);
  return [p-12,p,p+12].reduce((b,c)=>Math.abs(c-ref)<Math.abs(b-ref)?c:b);
}
function clampChord(pitches,s=START_MIDI,e=END_MIDI){
  let p=[...pitches].sort((a,b)=>a-b);
  while(p[0]<s+1)p=p.map(x=>x+12);
  while(p[p.length-1]>e-1)p=p.map(x=>x-12);
  return p;
}
function computeVoicedChords(currentChords,baseInversion){
  if(!currentChords.length)return [];
  const is251=currentChords.length===3&&currentChords[0].role==='subdom'&&currentChords[1].role==='dom'&&currentChords[2].role==='tonic';
  if(is251&&baseInversion===2){
    const iiR=NOTE_PC[currentChords[0].root],vR=NOTE_PC[currentChords[1].root],iR=NOTE_PC[currentChords[2].root],mid=60;
    const b1=nearestTo((iiR+7)%12,mid-3),ii=[b1,b1+3,b1+5,b1+8];
    const b2=nearestTo(vR,mid-3),v=[b2,b2+4,b2+7,b2+10];
    const b3=nearestTo((iR+7)%12,mid-3),i_=[b3,b3+5,b3+9];
    return [ii,v,i_].map(p=>clampChord(p));
  }
  if(is251&&baseInversion===3){
    const iiR=NOTE_PC[currentChords[0].root],vR=NOTE_PC[currentChords[1].root],iR=NOTE_PC[currentChords[2].root],mid=60;
    const b1=nearestTo((iiR+10)%12,mid),ii=[b1,b1+2,b1+5,b1+9];
    const b2=nearestTo((vR+4)%12,mid-1),v=[b2,b2+3,b2+6,b2+8];
    const b3=nearestTo(iR,mid),i_=[b3,b3+4,b3+7];
    return [ii,v,i_].map(p=>clampChord(p));
  }
  const voiced=[];
  for(let i=0;i<currentChords.length;i++){
    const c=currentChords[i],intervals=chordIntervals(c.role),pc=NOTE_PC[c.root];
    if(i===0){
      let r=START_MIDI+12+pc;if(r<START_MIDI+6)r+=12;if(r>START_MIDI+18)r-=12;
      let pitches=intervals.map(iv=>r+iv);
      pitches=applyInversion(pitches,Math.min(baseInversion,intervals.length-1));
      voiced.push(clampChord(pitches));
    }else voiced.push(clampChord(voiceLead(voiced[voiced.length-1],c.root,c.role)));
  }
  return voiced;
}
const CX=250,CY=250,R_OUT=230,R_IN=108;
function polarToXY(deg,r){const rad=(deg-90)*Math.PI/180;return [CX+r*Math.cos(rad),CY+r*Math.sin(rad)];}
function wedgePath(i){
  const slice=360/N,gap=1.2,s=i*slice-slice/2+gap,e=i*slice+slice/2-gap;
  const [x1,y1]=polarToXY(s,R_IN),[x2,y2]=polarToXY(s,R_OUT),[x3,y3]=polarToXY(e,R_OUT),[x4,y4]=polarToXY(e,R_IN);
  return `M${x1},${y1} L${x2},${y2} A${R_OUT},${R_OUT} 0 0,1 ${x3},${y3} L${x4},${y4} A${R_IN},${R_IN} 0 0,0 ${x1},${y1} Z`;
}
function arrowPath(fromIdx,toIdx){
  let a1=fromIdx*360/N,a2=toIdx*360/N;
  const [fx,fy]=polarToXY(a1,R_IN-3),[tx,ty]=polarToXY(a2,R_IN-3);
  let ca1=a1,ca2=a2;if(Math.abs(ca2-ca1)>180){ca1>ca2?ca2+=360:ca1+=360;}
  const [cpx,cpy]=polarToXY((ca1+ca2)/2,R_IN*0.48);
  return {d:`M${fx},${fy} Q${cpx},${cpy} ${tx},${ty}`,tx,ty};
}
function svgPoint(svgEl,clientX,clientY){const rect=svgEl.getBoundingClientRect();return [(clientX-rect.left)*(500/rect.width),(clientY-rect.top)*(500/rect.height)];}
function pointInWedge(px,py,i){
  const dx=px-CX,dy=py-CY,dist=Math.sqrt(dx*dx+dy*dy);
  if(dist<R_IN||dist>R_OUT)return false;
  let angle=(Math.atan2(dy,dx)*180/Math.PI+90+360)%360;
  const slice=360/N;let diff=(angle-i*slice+360)%360;if(diff>180)diff-=360;return Math.abs(diff)<slice/2;
}
const KEY_W=32,KEY_H=120,BLACK_W=20,BLACK_H=76;
const ST_TO_WHITE=[0,-1,1,-1,2,3,-1,4,-1,5,-1,6];
const IS_BLACK=[false,true,false,true,false,false,true,false,true,false,true,false];
const PIANO_W=14*KEY_W;
function midiToX(midi){
  const oct=Math.floor((midi-START_MIDI)/12),st=((midi-START_MIDI)%12+12)%12;
  if(IS_BLACK[st]){const pw=ST_TO_WHITE[(st-1+12)%12];return (oct*7+pw)*KEY_W+KEY_W-BLACK_W/2;}
  return (oct*7+ST_TO_WHITE[st])*KEY_W;
}
function midiToXC(midi){const st=((midi-START_MIDI)%12+12)%12;return IS_BLACK[st]?midiToX(midi)+BLACK_W/2:midiToX(midi)+KEY_W/2;}
function isBlackMidi(midi){return IS_BLACK[((midi-START_MIDI)%12+12)%12];}
const ROLE_COLOR={tonic:'#3dba6f',dom:'#4a8fe8',subdom:'#e8c93d',iv:'#e8c93d',secdom:'#e8843d'};
const SUBV_COLOR='#b44ae8';
function chordColor(ch){return ch?.sub?SUBV_COLOR:(ROLE_COLOR[ch?.role]||'#888');}
const SUBV_RN={base:'♭II',figures:['7']};
const C={bg:'#0d0d12',surface:'#16161e',surface2:'#1e1e28',border:'#252535',text:'#eae6db',muted:'#6a6a7e',dim:'#3a3a50',neutral:'#252535',neutralTx:'#b8b4c8'};

function RomanNumeral({base,figures=[],size=1.15,color='#0c0c14',weight=700}){
  const single=figures.length===1;
  return <span dir="ltr" style={{display:'inline-flex',alignItems:single?'flex-start':'center',fontFamily:"'Cinzel',serif",fontWeight:weight,color,lineHeight:1}}>
    <span style={{fontSize:`${size}rem`,letterSpacing:'0.01em'}}>{base}</span>
    {figures.length>0&&<span style={{display:'inline-flex',flexDirection:'column',justifyContent:'center',marginInlineStart:'0.1em',gap:'0.05em',transform:single?'translateY(-0.12em)':'none'}}>
      {figures.map((f,i)=><span key={i} style={{fontSize:`${size*0.55}rem`,lineHeight:1,fontWeight:weight}}>{f}</span>)}
    </span>}
  </span>;
}
function SvgRomanNumeral({x,y,base,figures=[],size=14,fill='#0c0c14'}){
  const figSize=size*0.58,baseWidth=base.length*size*0.62,hasFigs=figures.length>0;
  const baseX=hasFigs?x-figSize*0.45:x,figX=baseX+baseWidth/2+figSize*0.5;
  return <g style={{pointerEvents:'none',userSelect:'none'}}>
    <text x={baseX} y={y} textAnchor="middle" dominantBaseline="middle" fontFamily="'Cinzel',serif" fontSize={size} fontWeight="700" fill={fill}>{base}</text>
    {figures.length===1&&<text x={figX} y={y-size*0.22} textAnchor="middle" dominantBaseline="middle" fontFamily="'Cinzel',serif" fontSize={figSize} fontWeight="700" fill={fill}>{figures[0]}</text>}
    {figures.length===2&&<><text x={figX} y={y-figSize*0.5} textAnchor="middle" dominantBaseline="middle" fontFamily="'Cinzel',serif" fontSize={figSize} fontWeight="700" fill={fill}>{figures[0]}</text>
    <text x={figX} y={y+figSize*0.5} textAnchor="middle" dominantBaseline="middle" fontFamily="'Cinzel',serif" fontSize={figSize} fontWeight="700" fill={fill}>{figures[1]}</text></>}
  </g>;
}
function CircleOfFifths({chords,mode,tonicIdx,chainDepth,onSelect}){
  const svgRef=useRef(null);
  const handleClick=useCallback(e=>{if(!svgRef.current)return;const [px,py]=svgPoint(svgRef.current,e.clientX,e.clientY);for(let i=0;i<N;i++){if(pointInWedge(px,py,i)){onSelect(i);return;}}},[onSelect]);
  function renderArrows(){
    if(!chords.length)return null;
    const pairs=[];
    for(let i=0;i<chords.length-1;i++)pairs.push({f:chords[i].idx,t:chords[i+1].idx,cf:chordColor(chords[i]),ct:chordColor(chords[i+1]),dl:i*0.18});
    return pairs.map((p,k)=>{
      const {d,tx,ty}=arrowPath(p.f,p.t),uid=`ar${k}${tonicIdx}${mode}${chainDepth}${chords.map(c=>c.idx).join('')}`;
      const [fx2,fy2]=polarToXY(p.f*360/N,R_IN-3);
      return <g key={uid} style={{pointerEvents:'none'}}>
        <defs>
          <linearGradient id={`g${uid}`} gradientUnits="userSpaceOnUse" x1={fx2} y1={fy2} x2={tx} y2={ty}><stop offset="0%" stopColor={p.cf}/><stop offset="100%" stopColor={p.ct}/></linearGradient>
          <marker id={`m${uid}`} markerWidth="5" markerHeight="4" refX="4" refY="2" orient="auto" markerUnits="strokeWidth"><polygon points="0 0,5 2,0 4" fill={p.ct} stroke="#000" strokeWidth="0.3" strokeLinejoin="round"/></marker>
        </defs>
        <path d={d} fill="none" stroke="#000" strokeWidth="4.5" strokeLinecap="round" opacity="0.65" style={{strokeDasharray:360,animation:`drawArr 0.48s ease ${p.dl}s both`}}/>
        <path d={d} fill="none" stroke={`url(#g${uid})`} strokeWidth="2.8" strokeLinecap="round" opacity="0.85" markerEnd={`url(#m${uid})`} style={{strokeDasharray:360,animation:`drawArr 0.48s ease ${p.dl}s both`}}/>
      </g>;
    });
  }
  return <svg ref={svgRef} viewBox="0 0 500 500" role="img" aria-label="מעגל הקווינטות — לחיצה על פלח בוחרת סולם" style={{width:'min(480px,92vw)',height:'min(480px,92vw)',cursor:'pointer',display:'block'}} onClick={handleClick}>
    {KEYS.map((_,i)=>{
      const c=chords.find(ch=>ch.idx===i),role=c?.role||null,fill=c?chordColor(c):C.neutral;
      const [lx,ly]=polarToXY(i*360/N,(R_IN+R_OUT)/2);
      const textCol=role?'#0c0c14':C.neutralTx,label=role?c.name:DISPLAY[i],qualRN=role?(c.sub?SUBV_RN:funcRNGlobal[role]):null,isOrigOfSub=chords.some(ch=>ch.sub&&ch.origIdx===i);
      return <g key={i}>
        <path d={wedgePath(i)} fill={fill} stroke={C.bg} strokeWidth="2.5" style={{transition:'fill 0.22s',filter:role?`drop-shadow(0 0 14px ${fill}77)`:undefined}}/>
        {isOrigOfSub&&<path d={wedgePath(i)} fill="transparent" stroke={SUBV_COLOR} strokeWidth="2.5" strokeDasharray="7 5" opacity="0.8" style={{pointerEvents:'none'}}/>}
        <path d={wedgePath(i)} fill="transparent" stroke="transparent" style={{transition:'fill 0.15s'}} onMouseEnter={e=>e.currentTarget.setAttribute('fill','rgba(255,255,255,0.06)')} onMouseLeave={e=>e.currentTarget.setAttribute('fill','transparent')}/>
        <text x={lx} y={role?ly-10:ly} textAnchor="middle" dominantBaseline="middle" fontFamily="'Assistant',sans-serif" fontSize={role?19:22} fontWeight={role?700:500} fill={textCol} style={{pointerEvents:'none',transition:'all 0.2s',userSelect:'none'}}>{label}</text>
        {role&&qualRN&&<SvgRomanNumeral x={lx} y={ly+14} base={qualRN.base} figures={qualRN.figures||[]} size={16} fill="rgba(0,0,0,0.7)"/>}
      </g>;
    })}
    <circle cx={CX} cy={CY} r={R_IN-5} fill={C.surface} stroke={C.border} strokeWidth="1.5"/>
    <text x={CX} y={CY} textAnchor="middle" dominantBaseline="middle" fontFamily="'Cinzel',serif" fontSize="22" fontWeight="600" fill={C.dim} style={{userSelect:'none'}}>{mode==='ii-v-i'?'II–V–I':mode==='iv-v-i'?'IV–V–I':'V/V'}</text>
    <g style={{pointerEvents:'none'}}>
      {renderArrows()}
      {chords.filter(c=>c.sub).map((c,k)=>{
        const midR=(R_IN+R_OUT)/2,[ox,oy]=polarToXY(c.origIdx*360/N,midR),[sx,sy]=polarToXY(c.idx*360/N,midR);
        const lx=ox+(sx-ox)*0.3,ly=oy+(sy-oy)*0.3;
        return <g key={'sub'+k}><line x1={ox} y1={oy} x2={sx} y2={sy} stroke={SUBV_COLOR} strokeWidth="2" strokeDasharray="7 6" opacity="0.55"/>
          <text x={lx} y={ly-9} textAnchor="middle" fontFamily="'Cinzel',serif" fontSize="14" fontWeight="700" fill={SUBV_COLOR} style={{paintOrder:'stroke',stroke:C.bg,strokeWidth:4}}>SubV</text></g>;
      })}
    </g>
  </svg>;
}
function KeyGrid({tonicIdx,onSelect}){
  return <div role="group" aria-label="בחירת סולם" style={{display:'grid',gridTemplateColumns:'repeat(6,1fr)',gap:6,marginTop:12,maxWidth:'min(480px,92vw)'}}>
    {KEYS.map((k,i)=><button key={k.id} onClick={()=>onSelect(i)} aria-label={`בחר סולם ${k.display}`} aria-pressed={tonicIdx===i} style={{padding:'0.45rem 0',borderRadius:8,border:`1px solid ${tonicIdx===i?'#5555aa':C.border}`,background:tonicIdx===i?'#22223a':C.surface2,color:tonicIdx===i?C.text:C.muted,fontFamily:"'Assistant',sans-serif",fontSize:'0.95rem',fontWeight:600,cursor:'pointer',transition:'all 0.15s'}}>{k.display}</button>)}
  </div>;
}
const RN_BY_INV={
  0:{subdom:{base:'II',figures:['7']},dom:{base:'V',figures:['7']},tonic:{base:'I'}},
  1:{subdom:{base:'II',figures:['6','5']},dom:{base:'V',figures:['4','3']},tonic:{base:'I'}},
  2:{subdom:{base:'II',figures:['4','3']},dom:{base:'V',figures:['7']},tonic:{base:'I',figures:['6','4']}},
  3:{subdom:{base:'II',figures:['4','2']},dom:{base:'V',figures:['6','5']},tonic:{base:'I'}},
};
function ChordPanel({chords,mode,inv}){
  if(!chords.length)return <p style={{color:C.muted,fontSize:'1rem',lineHeight:1.7,textAlign:'center',padding:'1.8rem 0'}}>בחר סולם<br/>כדי להתחיל</p>;
  const is251=chords.length===3&&chords[0].role==='subdom';
  const funcRN=role=>(is251&&RN_BY_INV[inv]?.[role])||funcRNGlobal[role];
  const funcName={tonic:'טוניקה',dom:'דומיננטה',subdom:'סאב-דומיננטה',iv:'סאב-דומיננטה',secdom:'דומיננטה שניונית'};
  const rows=[];
  chords.forEach((chord,i)=>{
    if(i>0){
      const color=i===chords.length-1?ROLE_COLOR.tonic:chordColor(chord),prevCh=chords[i-1];
      const text=prevCh.sub?'פותר בחצי טון יורד':i===chords.length-1?'פותר לטוניקה':chord.role==='secdom'||chord.sub?`פותר ל־${chord.name}`:'יורד לדומיננטה';
      rows.push(<div key={'arr'+i} style={{display:'flex',alignItems:'center',gap:8,margin:'4px 0 6px 6px',color:C.muted,fontSize:'0.85rem'}}><span style={{fontSize:'1.3rem',color,lineHeight:1}}>↓</span>{text}</div>);
    }
    const rn=chord.sub?SUBV_RN:funcRN(chord.role);
    rows.push(<div key={i} style={{display:'flex',alignItems:'center',gap:12,marginBottom:8}}>
      <div style={{width:56,height:48,borderRadius:12,background:chordColor(chord),display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}><RomanNumeral base={rn.base} figures={rn.figures||[]} size={1.0}/></div>
      <div><div style={{fontSize:'0.75rem',color:C.muted,marginBottom:2,letterSpacing:'0.04em'}}>{chord.sub?'תחליף טריטוני (SubV)':funcName[chord.role]}</div>
      <div style={{fontFamily:"'Assistant',sans-serif",fontSize:'1.4rem',fontWeight:600,color:C.text,lineHeight:1}}>{chord.name}</div>
      {chord.sub&&<div style={{fontSize:'0.72rem',color:SUBV_COLOR,marginTop:2}}>מחליף את {chord.origName}</div>}</div>
    </div>);
  });
  rows.push(<div key="sum" style={{marginTop:12,paddingTop:10,borderTop:`1px solid ${C.border}`,fontSize:'0.82rem',color:C.muted,textAlign:'center',lineHeight:1.9}}>{chords.map(c=>c.name).join(' → ')}</div>);
  return rows;
}
function PianoKeyboard({chords,voiced,activeStep,activePitches,spelling}){
  const color=chordColor(chords[activeStep])||'#fff',pitches=voiced[activeStep]||[],whites=[],blacks=[];
  for(let midi=START_MIDI;midi<END_MIDI;midi++){
    const st=((midi-START_MIDI)%12+12)%12,active=activePitches.has(midi),x=midiToX(midi);
    if(!IS_BLACK[st])whites.push(<g key={midi}><rect x={x} y={0} width={KEY_W-2} height={KEY_H} rx="4" fill={active?color:'#f0ede6'} stroke="#aaa" strokeWidth="1" style={{transition:'fill 0.3s'}}/>
      {active&&<text x={x+KEY_W/2-1} y={KEY_H-12} textAnchor="middle" fontSize="11" fontFamily="'Assistant',sans-serif" fill="rgba(0,0,0,0.55)" fontWeight="600">{midiToNoteName(midi,spelling)}</text>}</g>);
    else blacks.push(<g key={midi}><rect x={x} y={0} width={BLACK_W} height={BLACK_H} rx="3" fill={active?color:'#1c1c1c'} stroke="#111" strokeWidth="1" style={{transition:'fill 0.3s'}}/>
      {active&&<text x={x+BLACK_W/2} y={BLACK_H-7} textAnchor="middle" fontSize="8.5" fontFamily="'Assistant',sans-serif" fill="rgba(255,255,255,0.8)" fontWeight="600">{midiToNoteName(midi,spelling)}</text>}</g>);
  }
  return <div style={{overflowX:'auto',paddingBottom:4,borderRadius:8}}>
    <div style={{position:'relative',width:PIANO_W}}>
      <svg viewBox={`0 0 ${PIANO_W} ${KEY_H+22}`} width={PIANO_W} height={KEY_H+22} style={{display:'block'}}>
        {whites}{blacks}
        {[0,1,2].map(oct=><text key={oct} x={oct*7*KEY_W+3} y={KEY_H+17} fontSize="10" fontFamily="'Assistant',sans-serif" fill={C.muted}>C{Math.floor((START_MIDI+oct*12)/12)-1}</text>)}
      </svg>
      {pitches.map((midi,vi)=>{
        const black=isBlackMidi(midi),left=midiToXC(midi),top=black?BLACK_H-28:KEY_H-34;
        return <div key={'v'+vi} aria-hidden="true" style={{position:'absolute',left:left-7,top,width:14,height:14,borderRadius:'50%',background:color,border:'2px solid rgba(0,0,0,0.55)',boxShadow:`0 0 8px ${color}aa`,transition:'left 0.45s cubic-bezier(0.4,0,0.2,1), top 0.45s cubic-bezier(0.4,0,0.2,1), background 0.3s',pointerEvents:'none'}}/>;
      })}
    </div>
  </div>;
}
function VoiceLeadingCanvas({voiced,chords}){
  const ref=useRef(null);
  useEffect(()=>{
    const canvas=ref.current;if(!canvas||voiced.length<2)return;
    canvas.width=PIANO_W;canvas.height=64;canvas.style.width='100%';
    const ctx=canvas.getContext('2d');ctx.clearRect(0,0,PIANO_W,64);
    const cw=PIANO_W/voiced.length;
    for(let ci=0;ci<voiced.length-1;ci++){
      const from=voiced[ci],to=voiced[ci+1],cf=chordColor(chords[ci]),ct=chordColor(chords[ci+1]),used=new Set();
      from.forEach(a=>{
        let best=-1,bd=Infinity;
        to.forEach((b,i)=>{if(!used.has(i)){const dd=Math.abs(b-a);if(dd<bd){bd=dd;best=i;}}});
        if(best===-1)best=0;used.add(best);const b=to[best];
        const ax=ci*cw+(midiToXC(a)/PIANO_W)*cw,bx=(ci+1)*cw+(midiToXC(b)/PIANO_W)*cw;
        const g=ctx.createLinearGradient(ax,8,bx,56);g.addColorStop(0,cf+'bb');g.addColorStop(1,ct+'bb');
        ctx.beginPath();ctx.moveTo(ax,8);ctx.bezierCurveTo(ax,30,bx,34,bx,56);ctx.strokeStyle=g;ctx.lineWidth=2.5;ctx.stroke();
        ctx.beginPath();ctx.arc(ax,8,4,0,Math.PI*2);ctx.fillStyle=cf;ctx.fill();
        ctx.beginPath();ctx.arc(bx,56,4,0,Math.PI*2);ctx.fillStyle=ct;ctx.fill();
      });
    }
  },[voiced,chords]);
  if(voiced.length<2)return null;
  return <canvas ref={ref} style={{display:'block',width:'100%',marginTop:6,borderRadius:4}}/>;
}
export default function App(){
  const [mode,setMode]=useState('ii-v-i'),[chainDepth,setChainDepth]=useState(3),[tonicIdx,setTonicIdx]=useState(null),[inv,setInv]=useState(0),[activeStep,setActiveStep]=useState(0),[isPlaying,setIsPlaying]=useState(false),[subs,setSubs]=useState(()=>new Set());
  const playRef=useRef(null),synthRef=useRef(null);
  const baseChords=useMemo(()=>tonicIdx!==null?buildChords(mode,tonicIdx,chainDepth):[],[mode,tonicIdx,chainDepth]);
  const chords=useMemo(()=>baseChords.map((ch,i)=>{
    if(!subs.has(i)||(ch.role!=='dom'&&ch.role!=='secdom'))return ch;
    const subIdx=(ch.idx+6)%N;
    return {...ch,sub:true,origIdx:ch.idx,origName:ch.name,idx:subIdx,root:NOTES[subIdx],name:DISPLAY[subIdx]+'⁷'};
  }),[baseChords,subs]);
  const toggleSub=useCallback(i=>{setSubs(prev=>{const n=new Set(prev);n.has(i)?n.delete(i):n.add(i);return n;});},[]);
  useEffect(()=>{setSubs(new Set());},[tonicIdx,mode,chainDepth]);
  const voiced=useMemo(()=>computeVoicedChords(chords,inv),[chords,inv]);
  const activePitches=useMemo(()=>new Set(voiced[activeStep]||[]),[voiced,activeStep]);
  const spelling=tonicIdx!==null?KEYS[tonicIdx].spelling:'sharp';
  const stopPlayback=useCallback(()=>{
    setIsPlaying(false);
    if(playRef.current){clearTimeout(playRef.current);playRef.current=null;}
    if(synthRef.current){try{synthRef.current.releaseAll();}catch(e){}}
  },[]);
  useEffect(()=>{stopPlayback();setActiveStep(0);},[tonicIdx,mode,chainDepth,inv,subs,stopPlayback]);
  const startPlayback=useCallback(async()=>{
    if(!voiced.length)return;
    await Tone.start();
    if(!synthRef.current)synthRef.current=new Tone.PolySynth(Tone.Synth,{oscillator:{type:'triangle'},envelope:{attack:0.01,decay:0.3,sustain:0.55,release:1.4},volume:-8}).toDestination();
    setIsPlaying(true);let step=0;const dur=1.8;
    function tick(){
      if(step>=voiced.length){setIsPlaying(false);playRef.current=null;return;}
      setActiveStep(step);synthRef.current.triggerAttackRelease(voiced[step].map(midiToTone),dur*0.85);step++;playRef.current=setTimeout(tick,dur*1000);
    }
    tick();
  },[voiced]);
  const handlePlay=useCallback(async()=>{if(isPlaying)stopPlayback();else await startPlayback();},[isPlaying,stopPlayback,startPlayback]);
  useEffect(()=>()=>stopPlayback(),[stopPlayback]);
  const BTN={background:C.surface2,border:`1px solid ${C.border}`,color:C.muted,fontFamily:"'Assistant',sans-serif",fontSize:'0.82rem',padding:'0.42rem 1rem',borderRadius:20,cursor:'pointer',whiteSpace:'nowrap',transition:'all 0.15s'};
  const BTN_ACT={...BTN,background:'#22223a',border:'1px solid #5555aa',color:C.text};
  const INV_BTN={background:C.surface2,border:`1px solid ${C.border}`,color:C.muted,fontFamily:"'Assistant',sans-serif",fontSize:'0.78rem',padding:'0.32rem 0.7rem',borderRadius:7,cursor:'pointer',transition:'all 0.15s'};
  const INV_ACT={...INV_BTN,background:'#22223a',border:'1px solid #5555aa',color:C.text};
  const activeRole=chords[activeStep]?.role;
  return <div dir="rtl" style={{background:C.bg,color:C.text,fontFamily:"'Assistant',sans-serif",minHeight:'100vh',display:'flex',flexDirection:'column',alignItems:'center',padding:'2rem 1rem 4rem'}}>
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Assistant:wght@300;400;500;600;700&family=Cinzel:wght@500;600;700&display=swap');
      @keyframes drawArr { from{stroke-dashoffset:360} to{stroke-dashoffset:0} }
      *{box-sizing:border-box;margin:0;padding:0}
      ::-webkit-scrollbar{width:5px;height:5px}
      ::-webkit-scrollbar-track{background:#16161e}
      ::-webkit-scrollbar-thumb{background:#353550;border-radius:3px}
      button:focus-visible{outline:2px solid #5555aa;outline-offset:2px}
    `}</style>
    <div style={{textAlign:'center',marginBottom:'1.6rem'}}>
      <h1 style={{fontFamily:"'Assistant',sans-serif",fontSize:'clamp(2rem,5vw,3rem)',fontWeight:700,letterSpacing:'0.01em',background:'linear-gradient(135deg,#eae6db 20%,#c4a84a)',WebkitBackgroundClip:'text',WebkitTextFillColor:'transparent',backgroundClip:'text',lineHeight:1.1,marginBottom:6}}>מעגל הקווינטות</h1>
      <p style={{color:C.muted,fontSize:'1rem',fontWeight:300,letterSpacing:'0.02em'}}>לחץ על סולם כדי לראות את הפונקציות ההרמוניות</p>
    </div>
    <div role="group" aria-label="בחירת מהלך הרמוני" style={{display:'flex',gap:8,flexWrap:'wrap',justifyContent:'center',marginBottom:'1.4rem'}}>
      {[['ii-v-i','IIm⁷ – V⁷ – I'],['iv-v-i','IV – V⁷ – I'],['chain','שרשרת דומיננטות שניוניות']].map(([m,lbl])=><button key={m} onClick={()=>setMode(m)} style={mode===m?BTN_ACT:BTN} aria-label={`מהלך ${lbl}`} aria-pressed={mode===m}>{lbl}</button>)}
    </div>
    {mode==='chain'&&<div style={{display:'flex',alignItems:'center',gap:12,marginBottom:'1.4rem',background:C.surface,border:`1px solid ${C.border}`,borderRadius:12,padding:'0.6rem 1.2rem'}}>
      <span style={{fontSize:'0.85rem',color:C.muted}}>מספר דומיננטות:</span>
      <button onClick={()=>setChainDepth(d=>Math.max(1,d-1))} aria-label="הפחת מספר דומיננטות" style={{width:34,height:34,background:C.surface2,border:`1px solid ${C.border}`,borderRadius:8,color:C.text,fontSize:'1.1rem',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>−</button>
      <span aria-live="polite" style={{fontFamily:"'Assistant',sans-serif",fontSize:'1.2rem',minWidth:24,textAlign:'center',color:C.text,fontWeight:700}}>{chainDepth}</span>
      <button onClick={()=>setChainDepth(d=>Math.min(6,d+1))} aria-label="הוסף דומיננטה שניונית" style={{width:34,height:34,background:C.surface2,border:`1px solid ${C.border}`,borderRadius:8,color:C.text,fontSize:'1.1rem',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>+</button>
    </div>}
    <div style={{display:'flex',gap:'2rem',alignItems:'flex-start',flexWrap:'wrap',justifyContent:'center',width:'100%',maxWidth:1060}}>
      <div style={{flexShrink:0,display:'flex',flexDirection:'column',alignItems:'center'}}>
        <CircleOfFifths chords={chords} mode={mode} tonicIdx={tonicIdx} chainDepth={chainDepth} onSelect={setTonicIdx}/>
        {chords.some(ch=>ch.role==='dom'||ch.role==='secdom')&&<div role="group" aria-label="תחליפים טריטוניים" style={{display:'flex',gap:8,flexWrap:'wrap',justifyContent:'center',marginTop:12,maxWidth:'min(480px,92vw)'}}>
          {chords.map((ch,i)=>(ch.role==='dom'||ch.role==='secdom')?<button key={i} onClick={()=>toggleSub(i)} aria-label={ch.sub?`בטל תחליף טריטוני — חזור ל־${ch.origName}`:`תחליף טריטוני עבור ${ch.name}`} aria-pressed={!!ch.sub}
            style={{padding:'0.35rem 0.8rem',borderRadius:8,fontSize:'0.8rem',border:`1px solid ${ch.sub?SUBV_COLOR:C.border}`,background:ch.sub?'rgba(180,74,232,0.15)':C.surface2,color:ch.sub?SUBV_COLOR:C.muted,cursor:'pointer',fontFamily:"'Assistant',sans-serif",fontWeight:600,transition:'all 0.15s'}}>
              {ch.sub?`SubV ✓ ${ch.name} (במקום ${ch.origName})`:`SubV ל־${ch.name}`}
            </button>:null)}
        </div>}
        <KeyGrid tonicIdx={tonicIdx} onSelect={setTonicIdx}/>
      </div>
      <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:18,padding:'1.6rem 1.5rem',width:290,minWidth:240,maxHeight:540,overflowY:'auto',flexShrink:0}}>
        <h2 style={{fontFamily:"'Assistant',sans-serif",fontSize:'1.25rem',fontWeight:600,marginBottom:'1.1rem',color:C.text,borderBottom:`1px solid ${C.border}`,paddingBottom:'0.75rem',letterSpacing:'0.01em'}}>{mode==='ii-v-i'?'IIm⁷ – V⁷ – I':mode==='iv-v-i'?'IV – V⁷ – I':'שרשרת דומיננטות'}</h2>
        <ChordPanel chords={chords} mode={mode} inv={inv}/>
      </div>
    </div>
    <div style={{display:'flex',gap:14,flexWrap:'wrap',justifyContent:'center',marginTop:'1.6rem'}}>
      {[['#e8c93d','סאב-דומיננטה'],['#4a8fe8','דומיננטה (V⁷)'],['#3dba6f','טוניקה (I)'],...(mode==='chain'?[['#e8843d','דומיננטה שניונית']]:[]),...(subs.size>0?[[SUBV_COLOR,'SubV — תחליף טריטוני']]:[])].map(([col,lbl])=><div key={lbl} style={{display:'flex',alignItems:'center',gap:6,fontSize:'0.82rem',color:C.muted}}><div style={{width:11,height:11,borderRadius:3,background:col,flexShrink:0}}/>{lbl}</div>)}
    </div>
    <p style={{marginTop:8,fontSize:'0.8rem',color:C.dim,textAlign:'center',letterSpacing:'0.02em'}}>V = צעד אחד קדימה &nbsp;•&nbsp; II = שני צעדים קדימה &nbsp;•&nbsp; IV = צעד אחד אחורה</p>
    <div style={{width:'100%',maxWidth:1060,marginTop:'2.2rem',background:C.surface,border:`1px solid ${C.border}`,borderRadius:20,padding:'1.4rem 1.6rem 1.6rem'}}>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:10,marginBottom:'0.6rem'}}>
        <h3 style={{fontFamily:"'Assistant',sans-serif",fontSize:'1.15rem',fontWeight:600,color:C.text,letterSpacing:'0.01em'}}>מקלדת — הולכת קולות</h3>
        <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
          <span style={{fontSize:'0.8rem',color:C.muted}}>היפוך:</span>
          {[['מצב ראשי',0],['היפוך I',1],['היפוך II',2],['היפוך III',3]].map(([lbl,val])=><button key={val} onClick={()=>setInv(val)} style={inv===val?INV_ACT:INV_BTN} aria-label={`בחר ${lbl}`} aria-pressed={inv===val}>{lbl}</button>)}
          <button onClick={handlePlay} aria-label={isPlaying?'עצור נגינה':'נגן את המהלך'} aria-pressed={isPlaying}
            style={{padding:'0.38rem 1.1rem',borderRadius:9,border:`1px solid ${isPlaying?'#3dba6f':'#5555aa'}`,background:isPlaying?'rgba(61,186,111,0.12)':'#1e1e30',color:isPlaying?'#3dba6f':C.text,fontSize:'0.82rem',cursor:'pointer',fontFamily:"'Assistant',sans-serif",fontWeight:500,display:'flex',alignItems:'center',gap:6,transition:'all 0.15s'}}>
            {isPlaying?'■ עצור':'▶ נגן'}
          </button>
        </div>
      </div>
      {chords.length>0&&activeRole&&<p aria-live="polite" style={{fontSize:'0.92rem',color:C.text,marginBottom:'1rem',padding:'0.5rem 0.9rem',borderRadius:9,background:C.surface2,borderRight:`3px solid ${chordColor(chords[activeStep])}`,transition:'border-color 0.3s'}}>
        <span style={{fontWeight:700,color:chordColor(chords[activeStep])}}>{chords[activeStep]?.name}</span>
        {' — '}{chords[activeStep]?.sub?SUBV_EXPLAIN:ROLE_EXPLAIN[activeRole]}
        {chords[activeStep]?.sub&&<span style={{color:C.muted}}>{' '}(במקום {chords[activeStep].origName})</span>}
      </p>}
      {chords.length===0?<p style={{color:C.muted,fontSize:'0.9rem',textAlign:'center',padding:'2rem 0'}}>בחר סולם במעגל כדי לראות את המקלדת</p>:<>
        <div role="group" aria-label="שלבי המהלך" style={{display:'flex',gap:8,marginBottom:'1rem',flexWrap:'wrap'}}>
          {chords.map((ch,i)=>{
            const rn=ch.sub?SUBV_RN:funcRNGlobal[ch.role];
            return <button key={i} onClick={()=>setActiveStep(i)} aria-label={`הצג אקורד ${ch.name}`} aria-pressed={i===activeStep} style={{flex:1,minWidth:80,padding:'0.55rem 0.6rem',borderRadius:10,border:`2px solid ${i===activeStep?'transparent':C.border}`,background:i===activeStep?chordColor(ch):C.surface2,color:i===activeStep?'#0c0c14':C.muted,cursor:'pointer',textAlign:'center',transition:'all 0.18s'}}>
              <div style={{fontFamily:"'Assistant',sans-serif",fontSize:'1.1rem',fontWeight:600}}>{ch.name}</div>
              <div style={{opacity:0.75,marginTop:3,display:'flex',justifyContent:'center'}}><RomanNumeral base={rn.base} figures={rn.figures||[]} size={0.8} color="currentColor" weight={600}/></div>
            </button>;
          })}
        </div>
        <PianoKeyboard chords={chords} voiced={voiced} activeStep={activeStep} activePitches={activePitches} spelling={spelling}/>
        <VoiceLeadingCanvas voiced={voiced} chords={chords}/>
      </>}
    </div>
  </div>;
}
