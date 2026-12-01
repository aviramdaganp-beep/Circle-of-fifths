import React, {useEffect,useState} from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import SecondaryHarmony from "./SecondaryHarmony.jsx";

function Site(){
  const [page,setPage]=useState(()=>location.hash==="#secondary"?"secondary":"circle");
  useEffect(()=>{
    const sync=()=>setPage(location.hash==="#secondary"?"secondary":"circle");
    window.addEventListener("hashchange",sync);
    return ()=>window.removeEventListener("hashchange",sync);
  },[]);
  return <>
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Assistant:wght@300;400;500;600;700&family=Cinzel:wght@500;600;700&display=swap');
      body{margin:0;background:#0d0d12}
      .harmony-nav{display:flex;justify-content:center;gap:8px;flex-wrap:wrap;padding:13px 10px 0;background:#0d0d12;font-family:Assistant,Arial,sans-serif;direction:rtl}
      .harmony-nav a{color:#a6a6b8;background:#16161e;border:1px solid #29293a;border-radius:24px;padding:8px 17px;font-size:.88rem;font-weight:600;text-decoration:none}
      .harmony-nav a[aria-current=page]{color:#eae6db;background:#26263a;border-color:#6666a0}
    `}</style>
    <nav className="harmony-nav" aria-label="ניווט באתר">
      <a href="#circle" aria-current={page==="circle"?"page":undefined}>מעגל הקווינטות</a>
      <a href="#secondary" aria-current={page==="secondary"?"page":undefined}>II–V–I שניוני</a>
    </nav>
    {page==="secondary"?<SecondaryHarmony/>:<App/>}
  </>;
}
createRoot(document.getElementById("root")).render(<Site/>);
