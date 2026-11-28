"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { ImagePlus, Plus, Send, Sparkles, X } from "lucide-react";
import { AppIcon } from "./app-icon";
import { ProductLink } from "./header-actions";
import { message, request } from "./request";

type Match = { id: string; name: string; imagePath: string; sizes: string[] };
type Reply = { reply: string; products: Match[] };
type Turn = Reply & { question: string; photoName?: string };

function ChatOrb({ small = false }: { small?: boolean }) {
  return <span className={`chat-orb${small ? " chat-orb-small" : ""}`} aria-hidden="true"><i /><i /></span>;
}

export function ShoppingChat() {
  const pathname = usePathname();
  return pathname === "/" || pathname === "/shop" ? <ShoppingChatPanel /> : null;
}

function ShoppingChatPanel() {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const focused = useRef("");
  const history = useRef<HTMLDivElement>(null);
  const pending = useRef(false);

  useLayoutEffect(() => {
    const log = history.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [open, turns, busy, error]);

  async function submit(data: FormData, element?: HTMLFormElement) {
    if (pending.current) return;
    const image = data.get("image");
    const hasImage = image instanceof File && image.size > 0;
    if (!hasImage) data.delete("image");
    const question = String(data.get("question") ?? "").trim();
    if (!question && !hasImage) return;
    data.set("focused", focused.current);
    data.set("history", JSON.stringify(turns.filter(turn => turn.reply).slice(-3).map(turn => [turn.question, turn.reply])));
    const turnIndex = turns.length;
    const sentPhotoName = hasImage ? image.name : undefined;
    setTurns(previous => [...previous, { question: question || "Reference photo", photoName: sentPhotoName, reply: "", products: [] }]);
    if (element) {
      element.reset();
      setPhoto(null);
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const answer = await request<Reply>("/api/shopping-chat", { method: "POST", body: data });
      if (answer.products[0]) focused.current = answer.products[0].id;
      setTurns(previous => previous.map((turn, index) => index === turnIndex ? { ...turn, ...answer } : turn));
    } catch (issue) { setError(message(issue)); }
    finally { pending.current = false; setBusy(false); }
  }

  const askAboutFitting = useEffectEvent((event: Event) => {
    const detail = (event as CustomEvent<Match>).detail;
    if (!detail?.id) return;
    focused.current = detail.id;
    setOpen(true);
    const data = new FormData();
    data.set("question", `I tried on ${detail.name}. What sizes are available?`);
    void submit(data);
  });

  useEffect(() => {
    const openFittedProduct = (event: Event) => askAboutFitting(event);
    window.addEventListener("fitora:ask-about-fitted-product", openFittedProduct);
    return () => window.removeEventListener("fitora:ask-about-fitted-product", openFittedProduct);
  }, []);

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const element = event.currentTarget;
    const data = new FormData(element);
    if (photo) data.set("image", photo);
    void submit(data, element);
  }

  function suggest(prompt: string) {
    if (!input.current) return;
    input.current.value = prompt;
    input.current.focus();
  }

  return <div className="shopping-chat">
    {open && <section id="shopping-chat-panel" aria-label="FITORA shopping assistant">
      <header className="shopping-chat-header">
        <ChatOrb small />
        <div className="shopping-chat-brand"><strong>FITORA Style Assistant</strong><span><i /> Here to help you find your fit</span></div>
        <button className="shopping-chat-close" aria-label="Close chat" onClick={() => setOpen(false)}><AppIcon icon={X}/></button>
      </header>
      <div ref={history} className="shopping-chat-history" role="log" aria-live="polite">
        {turns.length === 0 && <div className="shopping-chat-welcome">
          <span className="shopping-chat-eyebrow"><AppIcon icon={Sparkles} size={14}/> YOUR PERSONAL STYLE GUIDE</span>
          <h2>How can I help<br/>you today?</h2>
          <p>Find a piece you’ll love, check your size, or share a photo for a closer match.</p>
          <div className="shopping-chat-prompts">
            <button type="button" onClick={() => suggest("Help me find a shirt")}>Find a shirt</button>
            <button type="button" onClick={() => suggest("What size should I choose?")}>Check my size</button>
            <button type="button" onClick={() => photoInput.current?.click()}><AppIcon icon={ImagePlus} size={15}/> Match a photo</button>
          </div>
        </div>}
        {turns.map((turn, index) => <article key={index}>
          <p className="shopping-chat-question">{turn.question}</p>
          {turn.photoName && <small className="shopping-chat-sent-photo"><AppIcon icon={ImagePlus} size={14}/>{turn.photoName}</small>}
          {turn.reply && <div className="shopping-chat-answer"><ChatOrb small/><p>{turn.reply}</p></div>}
          {turn.products.map(item => <div className="shopping-chat-product" key={item.id} onClick={() => { focused.current = item.id; setOpen(false); }}>
            <ProductLink id={item.id}><Image src={item.imagePath} width={52} height={64} alt="" /><span><strong>{item.name}</strong><small>{item.sizes.join(", ") || "Out of stock"}</small></span><span className="shopping-chat-product-arrow" aria-hidden="true">↗</span></ProductLink>
          </div>)}
        </article>)}
        {busy && <p className="shopping-chat-loading" role="status"><ChatOrb small/> Finding the right pieces…</p>}
        {error && <p role="alert" className="shopping-chat-error">{error}</p>}
      </div>
      <form className="shopping-chat-composer" onSubmit={send}>
        {photo && <div className="shopping-chat-attachment"><ImagePlus size={15}/><span>{photo.name}</span><button type="button" aria-label="Remove attached photo" onClick={() => { setPhoto(null); if (photoInput.current) photoInput.current.value = ""; }}><AppIcon icon={X} size={15}/></button></div>}
        <div className="shopping-chat-compose-row">
          <button className="shopping-chat-attach" type="button" title="Attach a photo" aria-label="Attach a photo" disabled={busy} onClick={() => photoInput.current?.click()}><AppIcon icon={Plus} size={21}/></button>
          <input ref={input} name="question" aria-label="Your message" placeholder="Ask FITORA anything…" maxLength={500} disabled={busy}/>
          <input ref={photoInput} className="shopping-chat-file-input" name="image" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose a reference photo" disabled={busy} onChange={event => setPhoto(event.currentTarget.files?.[0] ?? null)}/>
          <button className="shopping-chat-send" aria-label="Send message" disabled={busy}><AppIcon icon={Send} size={17}/></button>
        </div>
        <small className="shopping-chat-hint">FITORA AI can make mistakes. Check product details before ordering.</small>
      </form>
    </section>}
    <button className="shopping-chat-toggle" aria-expanded={open} aria-controls="shopping-chat-panel" aria-label={open ? "Close FITORA Style Assistant" : "Open FITORA Style Assistant"} onClick={() => setOpen(value => !value)}><ChatOrb/><span>Style assistant</span></button>
  </div>;
}
