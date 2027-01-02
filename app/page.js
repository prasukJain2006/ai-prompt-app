"use client";
import { useEffect, useRef, useState } from "react";

const CATEGORIES = ["General", "Website / App", "Business", "Content / Social Media", "Study", "Coding", "Design / Image", "Video", "Marketing", "Resume / Job"];
const LESSONS = [
  ["Role do", "AI ko pehle batao wo kaun hai — 'Tum ek expert web developer ho…' Isse jawab ka level turant upar ho jata hai."],
  ["Goal saaf rakho", "Kya chahiye, kis ke liye chahiye — ek line me. Dhundhla goal = dhundhla jawab."],
  ["Context jodo", "Apni situation batao: budget, audience, level (beginner/expert). Jitna context, utna sahi jawab."],
  ["Format batao", "Output kaisa ho — bullet list, table, step-by-step, kitne words. Format fix karne se jawab usable banta hai."],
  ["Constraints lagao", "'Sirf free tools', 'Hindi me', '500 words ke andar' — limits AI ko sahi direction me rakhti hain."],
  ["Example do, phir sudharo", "Ek chhota example de do ki kaisa chahiye. Jawab pasand na aaye to 'aur simple karo' bolkar iterate karo — pehla jawab final nahi hota."],
];

const TICKER_IDEAS = ["website", "logo", "resume", "reel script", "gym diet plan", "business plan", "exam notes", "product photo", "youtube video", "cover letter", "app idea", "instagram caption"];

// Android app download. Play Store par app live hote hi is link ko
// Play Store wale link se badal dena hai.
const APP_DOWNLOAD_URL = "https://github.com/prasukJain2006/ai-prompt-app/releases/download/v1.1.0/app-release.apk";

function fmtDate(d) {
  if (!d) return "";
  const dt = new Date(d);
  if (isNaN(dt)) return "";
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

// ChatGPT me prompt bhara hua kholo. Bahut lamba prompt URL me nahi jata,
// tab sirf ChatGPT khulta hai aur prompt clipboard par hota hai (paste kar do).
function openInChatGPT(prompt) {
  navigator.clipboard.writeText(prompt).catch(() => {});
  const q = encodeURIComponent(prompt);
  const url = q.length < 6000 ? `https://chatgpt.com/?q=${q}` : "https://chatgpt.com/";
  window.open(url, "_blank", "noopener,noreferrer");
}

async function api(path, body, method = "POST") {
  const res = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Kuch gadbad ho gayi.");
  return data;
}

export default function Home() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("generate");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // auth state
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState(null); // {setupToken, qr, recoveryCodes}
  const [totpToken, setTotpToken] = useState(null);
  const [code, setCode] = useState("");
  const googleRef = useRef(null);

  // prompt state
  const [idea, setIdea] = useState("");
  const [category, setCategory] = useState("General");
  const [language, setLanguage] = useState("Hinglish");
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [installEvt, setInstallEvt] = useState(null);
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteCode, setDeleteCode] = useState("");
  const [wantExtension, setWantExtension] = useState(false);
  const [extCode, setExtCode] = useState("");

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    setIsInstalled(standalone);
    const onInstalled = () => { setIsInstalled(true); setInstallEvt(null); setShowInstallHelp(false); };
    window.addEventListener("appinstalled", onInstalled);
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, []);

  async function installApp() {
    if (installEvt) {
      installEvt.prompt();
      await installEvt.userChoice;
      setInstallEvt(null);
    } else {
      setShowInstallHelp(true);
    }
  }

  useEffect(() => {
    const onPrompt = (e) => { e.preventDefault(); setInstallEvt(e); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  useEffect(() => {
    // Chrome extension Google-login flow lands here: /?extension=1
    setWantExtension(new URLSearchParams(window.location.search).get("extension") === "1");
  }, []);

  async function makeExtensionCode() {
    setError(""); setBusy(true);
    try {
      const d = await api("/api/auth/extension-pair", { action: "create" });
      setExtCode(d.code);
    } catch (e) { setError(e.message); }
    setBusy(false);
  }

  useEffect(() => {
    fetch("/api/auth/me").then((r) => r.json()).then((d) => setUser(d.user)).catch(() => {}).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (user && tab === "history") loadHistory();
  }, [user, tab]);

  // DIRECT Google login (Google Identity Services one-tap account picker)
  useEffect(() => {
    if (user || loading) return;
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    if (!clientId) return;
    const init = () => {
      if (!window.google || !googleRef.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (resp) => {
          try {
            setError("");
            const d = await api("/api/auth/google", { credential: resp.credential });
            setUser(d.user);
          } catch (e) { setError(e.message); }
        },
      });
      window.google.accounts.id.renderButton(googleRef.current, {
        theme: "outline", size: "large", text: "continue_with", shape: "rectangular", width: 300,
      });
    };
    if (window.google) { init(); return; }
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = init;
    document.head.appendChild(s);
  }, [user, loading]);

  async function loadHistory() {
    try { const d = await api("/api/prompts", null, "GET"); setHistory(d.prompts); }
    catch (e) { setError(e.message); }
  }

  async function handleAuth(e) {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      if (mode === "signup") {
        const d = await api("/api/auth/signup", { name, email, password });
        setSetup(d);
      } else {
        const d = await api("/api/auth/login", { email, password });
        if (d.qr) setSetup(d); else if (d.needTotp) setTotpToken(d.setupToken);
        else setUser(d.user);
      }
    } catch (err) { setError(err.message); }
    setBusy(false);
  }

  async function handleVerify(e) {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      const token = setup ? setup.setupToken : totpToken;
      const d = await api("/api/auth/verify", { setupToken: token, code });
      setUser(d.user); setSetup(null); setTotpToken(null); setCode("");
      setNotice("Login ho gaya. Ab apna pehla prompt banao.");
    } catch (err) { setError(err.message); }
    setBusy(false);
  }

  async function generate(variationOf) {
    setError(""); setBusy(true); setCopied(false);
    try {
      const d = await api("/api/generate", { idea: variationOf ? idea || variationOf.title : idea, category, language, variationOf: variationOf?.prompt });
      setResult(d.prompt); setTab("generate");
    } catch (e) { setError(e.message); }
    setBusy(false);
  }

  async function deleteAccount(e) {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      await api("/api/auth/account", { confirm: deleteConfirm, password: deletePassword, code: deleteCode }, "DELETE");
      setUser(null); setResult(null); setHistory([]); setShowDelete(false);
      setNotice("Account aur saara data delete ho gaya.");
    } catch (err) { setError(err.message); }
    setBusy(false);
  }

  async function logout() {
    await api("/api/auth/logout", {}).catch(() => {});
    setUser(null); setResult(null); setHistory([]);
  }

  const filtered = history.filter((p) =>
    (p.title + p.prompt + (p.idea || "")).toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="wrap">
      <header className="site">
        <div className="wordmark">
          <span className="mark" aria-hidden="true">&gt;_</span>
          <a href="/">AI Prompt App</a>
          <span className="tag">Est. 2026 · Delhi</span>
        </div>
        {user ? (
          <nav className="links">
            {!isInstalled && <a className="quiet" href={APP_DOWNLOAD_URL}>Android app download karo</a>}
            <span className="who">{user.email}</span>
            <button className="quiet" onClick={() => setShowDelete(true)}>Account delete</button>
            <button className="quiet" onClick={logout}>Logout</button>
          </nav>
        ) : (
          <nav className="links">
            {!isInstalled && <a className="quiet" href={APP_DOWNLOAD_URL}>Android app download karo</a>}
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
        )}
      </header>

      {showInstallHelp && (
        <div className="install-help" role="dialog" aria-label="App install kaise karein">
          <div className="install-card">
            <div className="install-head">
              <b>App install karo</b>
              <button className="quiet" onClick={() => setShowInstallHelp(false)}>Band karo ✕</button>
            </div>
            <p><b>Android:</b> <a href={APP_DOWNLOAD_URL}>app download karo</a> (APK, 2 MB), file kholo, aur agar phone "unknown apps" ki permission mange to browser ke liye allow karke <b>Install</b> dabao. Play Store version jald aa raha hai.</p>
            <p><b>iPhone (Safari):</b> neeche <b>Share</b> button dabao → <b>Add to Home Screen</b> chuno → Add.</p>
            <p><b>Computer (Chrome/Edge):</b> address bar ke right side install wala icon dabao, ya ⋮ menu → <b>Install AI Prompt App</b>.</p>
            <p className="install-note">Note: WhatsApp/Instagram ke andar khuli site se install nahi hota — link ko Chrome ya Safari me kholo. Install ke baad home screen par logo wala icon ban jayega aur app full screen khulegi.</p>
          </div>
        </div>
      )}

      {showDelete && user && (
        <div className="install-help" role="dialog" aria-label="Account delete karo">
          <div className="install-card">
            <div className="install-head">
              <b>Account delete karo</b>
              <button className="quiet" onClick={() => setShowDelete(false)}>Band karo ✕</button>
            </div>
            <p>Ye tumhara account, saare saved prompts aur login hamesha ke liye hata dega. <b>Ye wapas nahi aayega.</b></p>
            <form onSubmit={deleteAccount}>
              <label htmlFor="del-confirm">Pakka karne ke liye DELETE likho</label>
              <input id="del-confirm" value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} autoComplete="off" required />
              <label htmlFor="del-password">Password (agar email se account banaya tha)</label>
              <input id="del-password" type="password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} autoComplete="current-password" />
              <label htmlFor="del-code">Authenticator code (agar two-step on hai)</label>
              <input id="del-code" value={deleteCode} onChange={(e) => setDeleteCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" />
              <button className="block" disabled={busy || deleteConfirm !== "DELETE"}>
                {busy ? "Delete ho raha hai…" : "Hamesha ke liye delete karo"}
              </button>
            </form>
          </div>
        </div>
      )}

      <div className="ticker" aria-hidden="true">
        <span className="ticker-track">
          {[0, 1].map((half) => (
            <span key={half}>
              {TICKER_IDEAS.map((ideaWord) => (
                <span key={ideaWord}>{ideaWord} <b>·</b> </span>
              ))}
            </span>
          ))}
        </span>
      </div>

      {error && <div className="error">{error}</div>}
      {notice && <div className="success">{notice}</div>}
      {wantExtension && (
        <div className="success" role="status">
          {user ? (
            extCode ? (
              <>Extension code: <b>{extCode}</b> — ye code extension me daalo. 10 minute me expire ho jayega, ek hi baar chalega.</>
            ) : (
              <>Chrome extension ke liye code banao, phir wo code extension me daal do.{" "}
              <button className="quiet" onClick={makeExtensionCode} disabled={busy}>Extension code banao</button></>
            )
          ) : (
            <>Chrome extension ke liye pehle yahan login karo (Google se bhi chalega), phir extension code milega.</>
          )}
        </div>
      )}

      {!user && !loading && (
        <main>
          <div className="hero">
            <span className="side-label">Prompt likhne ka kaam — app par chhodo</span>
            <div>
              <p className="eyebrow">Prompt likhne ka kaam, app par chhodo</p>
              <h1>Ek word likho. <em>Poora prompt</em> tayyar milega.</h1>
              <p className="lede">
                Zyadaatar log AI se isliye achha jawab nahi paate kyunki unka prompt
                aadha hota hai — role nahi, format nahi, koi constraint nahi.
                Yahan tum sirf idea likhte ho, jaise &ldquo;website&rdquo;. Baaki
                requirements app khud jod deti hai, aur har baar ek naye angle se,
                taaki prompt repeat na ho.
              </p>
              <p className="muted">
                Bana hua prompt ChatGPT, Gemini ya kisi bhi AI tool me paste kar do.
              </p>
              <span className="stamp">Har baar <b>naya angle</b> — repeat nahi</span>
            </div>

            <div className="panel">
              <div className="panel-bar"><span>{setup || totpToken ? "Security check" : "Andar aao"}</span><span>Form 01</span></div>
              <h2>{setup ? "Two-step setup" : totpToken ? "Two-step verification" : mode === "signup" ? "Account banao" : "Login karo"}</h2>

              {setup ? (
                <form onSubmit={handleVerify}>
                  <p className="muted">Authenticator app (Google Authenticator ya Authy) se ye QR scan karo.</p>
                  <div className="qr"><img src={setup.qr} alt="Two-step QR code" width="220" height="220" /></div>
                  <p className="small muted">Recovery codes kahin likh kar rakho. Phone kho jaye to yahi kaam aayenge, aur har code sirf ek baar chalega.</p>
                  <div className="codes">{setup.recoveryCodes.map((c) => <span key={c}>{c}</span>)}</div>
                  <label htmlFor="setup-code">Authenticator ka 6-digit code</label>
                  <input id="setup-code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" required />
                  <button className="block" disabled={busy}>{busy ? "Check ho raha hai…" : "Verify karke andar jao"}</button>
                </form>
              ) : totpToken ? (
                <form onSubmit={handleVerify}>
                  <p className="muted">Authenticator app ka 6-digit code daalo, ya ek recovery code.</p>
                  <label htmlFor="totp-code">Code</label>
                  <input id="totp-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" required />
                  <button className="block" disabled={busy}>{busy ? "Check ho raha hai…" : "Verify karo"}</button>
                </form>
              ) : (
                <>
                  <div className="google-box" ref={googleRef}></div>
                  <div className="divider">ya email se</div>
                  <form onSubmit={handleAuth}>
                    {mode === "signup" && (
                      <>
                        <label htmlFor="name">Naam</label>
                        <input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
                      </>
                    )}
                    <label htmlFor="email">Email</label>
                    <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
                    <label htmlFor="password">Password</label>
                    <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                      autoComplete={mode === "signup" ? "new-password" : "current-password"} required />
                    {mode === "signup" && <p className="small muted" style={{ marginTop: 6 }}>Kam se kam 10 character. Sign up ke baad two-step verification bhi set hoga.</p>}
                    <button className="block" disabled={busy}>
                      {busy ? "Ruko…" : mode === "signup" ? "Sign up karo" : "Login karo"}
                    </button>
                  </form>
                  <p className="switch-line">
                    {mode === "signup" ? "Pehle se account hai? " : "Account nahi hai? "}
                    <a href="#" onClick={(e) => { e.preventDefault(); setMode(mode === "signup" ? "login" : "signup"); setError(""); }}>
                      {mode === "signup" ? "Login karo" : "Sign up karo"}
                    </a>
                  </p>
                </>
              )}
            </div>
          </div>

          <section className="example">
            <div className="sec-head"><span className="no">01</span><h2>Ek <em>example</em> dekho</h2></div>
            <p className="muted">Tumne ek word likha. App ne ye banaya.</p>
            <div className="doc">
              <div className="doc-head"><span>Input: <b>&ldquo;website&rdquo;</b></span><span>Website / App · Hinglish</span></div>
              <div className="doc-body">
                <p>
                  Tum ek experienced web developer aur UI designer ho. Mere liye ek
                  business website ka poora plan banao — homepage, services, pricing
                  aur contact. Har section ke liye heading, wahan kya likha jaye, aur
                  layout kaisa ho, ye teeno batao.
                </p>
                <p>
                  Website phone par theek dikhni chahiye, load fast hona chahiye, aur
                  Google search me aane ke liye basic SEO bhi shamil karo. Jawab
                  step-by-step do, is order me ki main bina coding jaane bhi follow
                  kar sakun. Jahan koi decision lena pade, wahan do options dekar
                  batao ki kaunsa kab sahi hai.
                </p>
                <p className="note">
                  Role, sections, mobile, speed, SEO, format — ye sab app ne joda.
                  Tumne sirf &ldquo;website&rdquo; likha tha.
                </p>
              </div>
            </div>
          </section>

          <section className="how">
            <div className="sec-head"><span className="no">02</span><h2>Kaise <em>kaam</em> karta hai</h2></div>
            <ol>
              <li>
                <span className="n">01</span>
                <div>
                  <b>Idea likho</b>
                  <p>Ek word ya ek chhoti line. Category chuno — website, business, study, resume — aur language: Hinglish, English ya Hindi.</p>
                </div>
              </li>
              <li>
                <span className="n">02</span>
                <div>
                  <b>App requirements jodti hai</b>
                  <p>Us field me jo cheezein maangni chahiye — role, format, constraints, quality checks — wo sab prompt me aa jata hai. Har baar naya angle, aur pichhle prompts dekh kar repeat roka jata hai.</p>
                </div>
              </li>
              <li>
                <span className="n">03</span>
                <div>
                  <b>Copy karke kahin bhi use karo</b>
                  <p>Prompt tumhare account me save rehta hai. Pasand na aaye to ek click me naya variation banao, purana wala history me rahega.</p>
                </div>
              </li>
            </ol>
          </section>
        </main>
      )}

      {user && (
        <main>
          <div className="tabs">
            {[["generate", "Prompt banao"], ["history", "Mere prompts"], ["seekho", "Seekho"]].map(([k, label]) => (
              <button key={k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>{label}</button>
            ))}
          </div>

          {tab === "generate" && (
            <div className="section">
              <p className="eyebrow">Naya prompt</p>
              <h2>Kya <em>banana</em> hai?</h2>
              <p className="muted">Sirf idea likho. Requirements app jodegi.</p>
              <label htmlFor="idea">Idea</label>
              <input id="idea" className="idea-input" placeholder='Jaise "website", "gym diet plan", "resume"' value={idea}
                onChange={(e) => setIdea(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && idea.trim() && generate()} />
              <label>Category</label>
              <div className="seg-wrap" role="group" aria-label="Category">
                {CATEGORIES.map((c) => (
                  <button key={c} type="button" className={category === c ? "on" : ""} onClick={() => setCategory(c)}>{c}</button>
                ))}
              </div>
              <label>Language</label>
              <div className="seg" role="group" aria-label="Language">
                {["Hinglish", "English", "Hindi"].map((l) => (
                  <button key={l} type="button" className={language === l ? "on" : ""} onClick={() => setLanguage(l)}>{l}</button>
                ))}
              </div>
              <button className="block accent" disabled={busy || !idea.trim()} onClick={() => generate()}>
                {busy ? "Prompt ban raha hai…" : "Prompt banao →"}
              </button>

              {result && (
                <div>
                  <p className="result-kicker">Tayyar hai — copy karke paste karo</p>
                  <h3 className="result-title">{result.title}</h3>
                  <pre className="prompt">{result.prompt}</pre>
                  {result.notes && <p className="notes"><b>Ye prompt kyun kaam karega:</b> {result.notes}</p>}
                  <div className="actions">
                    <button className="accent" onClick={() => { openInChatGPT(result.prompt); setCopied(true); }}>ChatGPT me kholo →</button>
                    <button onClick={() => { navigator.clipboard.writeText(result.prompt); setCopied(true); }}>
                      {copied ? "Copy ho gaya" : "Copy karo"}
                    </button>
                    <button className="secondary" disabled={busy} onClick={() => generate(result)}>Naya variation</button>
                  </div>
                  <p className="muted">ChatGPT me prompt bhara hua milega, bas send dabana hai. Prompt copy bhi ho jata hai, kahin aur paste karna ho to.</p>
                </div>
              )}
            </div>
          )}

          {tab === "history" && (
            <div className="section">
              <p className="eyebrow">Index</p>
              <h2>Mere <em>prompts</em></h2>
              <label htmlFor="search">Search</label>
              <input id="search" placeholder="Title ya shabd likho" value={search} onChange={(e) => setSearch(e.target.value)} />
              <div style={{ marginTop: 20 }}>
                {filtered.length === 0 && (
                  <p className="muted">
                    {history.length === 0
                      ? "Abhi koi prompt save nahi hai. Pehla prompt banao, wo yahan dikhega."
                      : "Is search se kuch nahi mila."}
                  </p>
                )}
                {filtered.map((p, i) => (
                  <div className="history-item" key={p.id}>
                    <div className="history-head">
                      <span className="idx">№ {String(i + 1).padStart(2, "0")}</span>
                      <span className="title">{p.title}{p.favourite ? <span className="fav-tag">Favourite</span> : null}</span>
                      <span className="meta">{p.category} · {p.language}{p.created_at ? <><br />{fmtDate(p.created_at)}</> : null}</span>
                    </div>
                    <pre className="prompt">{p.prompt}</pre>
                    <div className="actions">
                      <button className="accent" onClick={() => openInChatGPT(p.prompt)}>ChatGPT me kholo →</button>
                      <button className="secondary" onClick={() => navigator.clipboard.writeText(p.prompt)}>Copy</button>
                      <button className="secondary" onClick={async () => { await api("/api/prompts", { id: p.id, favourite: !p.favourite }, "PATCH"); loadHistory(); }}>
                        {p.favourite ? "Favourite hatao" : "Favourite karo"}
                      </button>
                      <button className="secondary" disabled={busy} onClick={() => generate(p)}>Naya variation</button>
                      <button className="quiet" onClick={async () => { await api("/api/prompts", { id: p.id }, "DELETE"); loadHistory(); }}>Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "seekho" && (
            <div className="section">
              <p className="eyebrow">Chhe lessons</p>
              <h2>Prompt banana <em>seekho</em></h2>
              <p className="muted">Ye samajh liya to kisi bhi AI tool se behtar jawab milega — app ke bina bhi.</p>
              <div style={{ marginTop: 28 }}>
                {LESSONS.map(([t, b], i) => (
                  <div className="lesson" key={t}>
                    <span className="big">{String(i + 1).padStart(2, "0")}</span>
                    <div><b>{t}</b><p>{b}</p></div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      )}

      <footer className="site">
        <span className="big-word">AI Prompt <i>App</i></span>
        <span>Ek word likho, poora prompt pao</span>
        <span className="foot-links">
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
        </span>
      </footer>
    </div>
  );
}
