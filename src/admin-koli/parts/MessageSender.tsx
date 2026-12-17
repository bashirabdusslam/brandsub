// Customer message sender, KoliData-style. Same RPCs, image upload helper, idempotent retry and messages as
// ProviderNotifications; only the layout is new.
import { useCallback, useEffect, useRef, useState } from "react";
import { notificationImageUrl, uploadNotificationImage } from "../../notificationMedia";
import { supabase } from "../../lib/supabase";
import { Icon } from "../icons";
import { Alerts, Card, Chip, Empty, Field, FormCard, Note, OptionCards } from "../ui";
import { fmtDate } from "../data";

type Target = { id: string; display_name: string };
type Sent = { id: string; title: string; body: string; created_at: string; recipients: number; push_accepted: number; push_pending: number; push_unavailable: number };
type Intent = { id: string; title: string; body: string; customer: string | null; image: string | null };

export default function MessageSender({ businessId }: { businessId: string }) {
  const [title, setTitle] = useState(""), [body, setBody] = useState(""), [audience, setAudience] = useState<"all" | "one">("all"), [search, setSearch] = useState(""), [targets, setTargets] = useState<Target[]>([]), [customer, setCustomer] = useState("");
  const [history, setHistory] = useState<Sent[]>([]), [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [pending, setPending] = useState<Intent | null>(null), [loading, setLoading] = useState(false), [confirm, setConfirm] = useState(false);
  const [image, setImage] = useState<string | null>(null), [imageFile, setImageFile] = useState<File | null>(null), [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const lock = useRef(false), live = useRef(true), loadVersion = useRef(0), targetVersion = useRef(0);
  const load = useCallback(async () => {
    const version = ++loadVersion.current; setLoading(true);
    try { const { data, error: e } = await supabase.rpc("brandsub_notification_sent", { p_business_id: businessId }); if (e) throw e; if (!Array.isArray(data)) throw new Error("response"); if (live.current && version === loadVersion.current) setHistory(data); }
    catch { if (live.current && version === loadVersion.current) setError("Could not load sent messages. Please refresh."); }
    finally { if (live.current && version === loadVersion.current) setLoading(false); }
  }, [businessId]);
  useEffect(() => { live.current = true; void load(); return () => { live.current = false; loadVersion.current++; targetVersion.current++; }; }, [load]);
  async function find() {
    const version = ++targetVersion.current; setError("");
    try { const { data, error: e } = await supabase.rpc("brandsub_notification_targets", { p_business_id: businessId, p_search: search }); if (e || !Array.isArray(data)) throw new Error("targets"); if (live.current && version === targetVersion.current) { setTargets(data); setCustomer(""); } }
    catch { if (live.current) setError("Could not load customers. Try again."); }
  }
  async function send() {
    if (lock.current || uploading) return;
    if (imageFile) { setError("Upload or remove the selected image before sending."); return; }
    const intent = pending ?? { id: crypto.randomUUID(), title: title.trim(), body: body.trim(), customer: audience === "all" ? null : customer, image };
    if (!intent.title || !intent.body || (audience === "one" && !intent.customer)) { setError("Enter a title, message and recipient."); return; }
    lock.current = true; setBusy(true); setError(""); setNotice(""); setPending(intent);
    try {
      const { data, error: e } = await supabase.rpc("brandsub_notification_send_rich", { p_business_id: businessId, p_request_id: intent.id, p_title: intent.title, p_body: intent.body, p_customer_id: intent.customer, p_image_path: intent.image });
      if (e) { if (["22023", "42501", "23503"].includes(e.code)) { setPending(null); setConfirm(false); } throw new Error(["22023", "42501"].includes(e.code) ? e.message : "Delivery could not be confirmed. Retry this same message to check it safely."); }
      if (data?.success !== true || typeof data.message_id !== "string") throw new Error("Delivery could not be confirmed. Retry this same message.");
      if (!live.current) return;
      setPending(null); setConfirm(false); setTitle(""); setBody(""); setImage(null); setImageFile(null); if (fileInput.current) fileInput.current.value = "";
      setNotice(`Saved in ${data.recipients} customer inboxes. Push queued for ${data.push_devices} registered phones.`); await load();
    } catch (cause) { if (live.current) setError(cause instanceof Error ? cause.message : "Unable to send message."); }
    finally { lock.current = false; if (live.current) setBusy(false); }
  }
  async function upload() {
    if (!imageFile || lock.current || pending) return;
    lock.current = true; setUploading(true); setError("");
    try { const path = await uploadNotificationImage(supabase, businessId, imageFile); if (live.current) { setImage(path); setImageFile(null); setConfirm(false); if (fileInput.current) fileInput.current.value = ""; } }
    catch (cause) { if (live.current) setError(cause instanceof Error ? cause.message : "Image upload failed."); }
    finally { lock.current = false; if (live.current) setUploading(false); }
  }
  const frozen = busy || uploading || pending !== null;
  const previewUrl = (pending?.image ?? image) ? notificationImageUrl(supabase, (pending?.image ?? image)!) ?? undefined : undefined;
  const showReview = confirm || !!pending;

  return <>
    <Note icon="send">Send a message to your customers’ app inbox and phones. Keep private account details out of announcements.</Note>
    <FormCard icon="send" title="New message" subtitle="Pick who gets it, then write your message.">
      <form onSubmit={(e) => { e.preventDefault(); setError(""); setConfirm(true); }}>
        <Field group label="Audience">
          <OptionCards label="Audience" value={audience} disabled={frozen} onChange={(v) => { setAudience(v); setConfirm(false); }}
            options={[{ id: "all", title: "All customers", text: "Everyone active in your app", icon: "users" }, { id: "one", title: "One customer", text: "Find by name", icon: "user" }] as const} />
        </Field>
        {audience === "one" && <div className="ka-findcust">
          <Field label="Find customer by name"><div className="ka-inline"><input className="ka-input" value={search} disabled={frozen} maxLength={80} placeholder="Customer name" onChange={(e) => setSearch(e.target.value)} /><button type="button" className="ka-btn" disabled={frozen} onClick={() => void find()}><Icon name="search" />Find</button></div></Field>
          <Field label="Customer"><select className="ka-input" value={customer} disabled={frozen} required onChange={(e) => { setCustomer(e.target.value); setConfirm(false); }}><option value="">{targets.length ? "Select a customer" : "Search first"}</option>{targets.map((t) => <option key={t.id} value={t.id}>{t.display_name} · {t.id.slice(0, 8)}</option>)}</select></Field>
        </div>}
        <Field label="Title" counter={`${title.length}/100`}><input className="ka-input" value={title} disabled={frozen} required maxLength={100} placeholder="e.g. Data prices reduced" onChange={(e) => { setTitle(e.target.value); setConfirm(false); }} /></Field>
        <Field label="Message" counter={`${body.length}/1000`} hint="No passwords, PINs or payment keys."><textarea className="ka-input" rows={5} value={body} disabled={frozen} required maxLength={1000} placeholder="Write your message…" onChange={(e) => { setBody(e.target.value); setConfirm(false); }} /></Field>
        <Field group label="Image (optional)" hint="PNG, JPG or WebP, up to 900 KB. The image link is public, so use a promotion image.">
          <input ref={fileInput} id="ka-msg-image" className="ka-file" type="file" accept="image/png,image/jpeg,image/webp" disabled={frozen} onChange={(e) => { setImageFile(e.target.files?.[0] ?? null); setConfirm(false); }} />
          {!imageFile && !image && <button type="button" className="ka-btn ka-dropzone" disabled={frozen} onClick={() => fileInput.current?.click()}><Icon name="image" />Add an image</button>}
          {imageFile && <div className="ka-filechip" style={{ marginTop: 0 }}><Icon name="image" /><span>{imageFile.name}</span></div>}
          {imageFile && <div className="ka-actionrow" style={{ marginTop: 10 }}><button type="button" className="ka-btn is-primary" disabled={frozen} onClick={() => void upload()}><Icon name="upload" />{uploading ? "Uploading…" : "Upload image"}</button><button type="button" className="ka-btn" disabled={frozen} onClick={() => { setImageFile(null); if (fileInput.current) fileInput.current.value = ""; }}>Cancel</button></div>}
          {image && <div className="ka-imgprev"><img src={notificationImageUrl(supabase, image) ?? undefined} alt="Notification preview" /><button type="button" className="ka-btn is-sm is-danger" disabled={frozen} onClick={() => { setImage(null); setConfirm(false); }}><Icon name="trash" />Remove image</button></div>}
        </Field>
        {!showReview && <button type="submit" className="ka-btn is-primary is-block"><Icon name="eye" />Review message</button>}
      </form>
      {showReview && <div className="ka-review" style={{ marginBottom: 0 }}>
        <h3>Preview</h3>
        <p>{(pending ? pending.customer === null : audience === "all") ? "Audience: all active customers of this business." : "Audience: the selected customer."}</p>
        <div className="ka-preview-msg"><Chip icon="bell" /><div><strong>{pending?.title ?? title}</strong><p className="ka-bubble">{pending?.body ?? body}</p>{previewUrl && <img src={previewUrl} alt="" />}</div></div>
        <div className="ka-actionrow">
          <button type="button" className="ka-btn is-primary" disabled={busy || uploading || Boolean(imageFile)} onClick={() => void send()}><Icon name="send" />{busy ? "Sending…" : pending ? "Retry same message" : "Send notification"}</button>
          {!pending && <button type="button" className="ka-btn" onClick={() => setConfirm(false)}><Icon name="edit" />Edit</button>}
        </div>
      </div>}
      {(error || notice) && <div style={{ marginTop: 14 }}><Alerts error={error} message={notice} /></div>}
    </FormCard>
    <Card className="ka-fcard ka-history">
      <div className="ka-fcard-head"><Chip icon="inbox" tone="slate" /><div><h2>Recent messages</h2><p>“Push accepted” means Firebase took the request; it does not confirm the customer read it.</p></div><button type="button" className="ka-icon-btn" aria-label="Refresh sent messages" disabled={loading} onClick={() => void load()}><Icon name="refresh" /></button></div>
      {!loading && history.length === 0 && <Empty icon="send" title="No messages yet" text="Messages you send will appear here." />}
      {history.map((m) => <div className="ka-listrow" key={m.id}>
        <Chip icon="bell" tone="indigo" />
        <div><strong>{m.title}</strong><small>{fmtDate(m.created_at, true)}</small><p className="ka-bubble">{m.body}</p>
          <div className="ka-mitem-meta" style={{ marginTop: 8 }}><span><b>{m.recipients}</b> inboxes</span><span className="ka-ok">{m.push_accepted} push accepted</span><span>{m.push_pending} queued</span><span>{m.push_unavailable} unavailable</span></div></div>
      </div>)}
    </Card>
  </>;
}
