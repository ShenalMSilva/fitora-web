"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { message, request } from "./request";

const colors = ["Black", "White", "Navy", "Blue", "Green", "Brown", "Beige", "Grey", "Red", "Pink"];
const hobbies = ["Casual wear", "Workwear", "Travel", "Fitness", "Outdoor", "Minimal style", "Streetwear"];
const steps = ["Birthday", "Collection", "Measurements", "Style preferences", "T-shirt fit", "Trouser fit"];

export function OnboardingWizard({ onComplete }: { onComplete?: () => void } = {}) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [gender, setGender] = useState("");
  const [favoriteColors, setFavoriteColors] = useState<string[]>([]);
  const [selectedHobbies, setSelectedHobbies] = useState<string[]>([]);
  const [unit, setUnit] = useState<"cm" | "in">("cm");

  function toggle(list: string[], value: string, setter: (values: string[]) => void) {
    setter(list.includes(value) ? list.filter(item => item !== value) : [...list, value]);
  }
  function next() {
    if (step === 1 && !gender) { setError("Choose the collection you shop before continuing."); return; }
    const section = document.querySelector<HTMLElement>(`[data-onboarding-step="${step}"]`);
    const fields = Array.from(section?.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input,select") ?? []);
    const invalid = fields.find(field => !field.checkValidity());
    if (invalid) { invalid.reportValidity(); invalid.focus(); return; }
    setError(""); setStep(value => Math.min(value + 1, steps.length - 1));
  }
  function centimeters(name: string) {
    const input = document.querySelector<HTMLInputElement>(`[name="${name}"]`);
    const value = Number(input?.value);
    return Math.round(value * (unit === "in" ? 2.54 : 1) * 100) / 100;
  }
  function field(name: string) {
    return document.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)?.value ?? "";
  }
  async function finish() {
    setBusy(true); setError("");
    try {
      await request("/api/account/onboarding", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        birthday: field("birthday"), gender,
        heightCm: centimeters("heightCm"), chestCm: centimeters("chestCm"),
        waistCm: centimeters("waistCm"), hipCm: centimeters("hipCm"),
        shoulderCm: centimeters("shoulderCm"), inseamCm: centimeters("inseamCm"),
        favoriteColors, hobbies: selectedHobbies, tshirtFit: field("tshirtFit"), trouserFit: field("trouserFit"),
      }) });
      if (onComplete) onComplete();
      else { router.replace("/"); router.refresh(); }
    } catch (issue) { setError(message(issue)); setBusy(false); }
  }

  return <div className="store-form panel onboarding-form">
    <div className="onboarding-progress" aria-label={`Step ${step + 1} of ${steps.length}`}>
      <div><span>STEP {step + 1} OF {steps.length}</span><strong>{steps[step]}</strong></div>
      <div className="onboarding-progress-track">{steps.map((label, index) => <i key={label} className={index <= step ? "is-current" : ""} />)}</div>
    </div>
    <section data-onboarding-step="0" hidden={step !== 0}>
      <h2>When is your birthday?</h2><p className="muted">We use your age to keep style and fit suggestions relevant.</p>
      <label>Birthday<input name="birthday" type="date" autoComplete="bday" min="1900-01-01" max={new Date().toISOString().slice(0, 10)} required /></label>
    </section>
    <section data-onboarding-step="1" hidden={step !== 1}>
      <h2>Which collection do you shop?</h2><p className="muted">We’ll use this to show the right clothing range.</p>
      <div className="onboarding-choices">{["Men", "Women"].map(value => <button key={value} type="button" className={gender === value ? "selected" : ""} aria-pressed={gender === value} onClick={() => setGender(value)}>{value}</button>)}</div>
    </section>
    <section data-onboarding-step="2" hidden={step !== 2}>
      <h2>Your fit measurements</h2><p className="muted">Use a soft tape and measure around your body. These stay private to your account.</p>
      <label>Measurement unit<select value={unit} onChange={event => setUnit(event.target.value === "in" ? "in" : "cm")}><option value="cm">Centimetres</option><option value="in">Inches</option></select></label>
      <div className="onboarding-measurements">{([["heightCm","Height",80,250],["chestCm","Chest or bust",30,250],["waistCm","Waist",30,250],["hipCm","Hips",30,300],["shoulderCm","Shoulders",20,100],["inseamCm","Inside leg",30,150]] as [string,string,number,number][]).map(([name,label,min,max]) =>
        <label key={name}>{label} ({unit})<input name={name} type="number" min={unit === "in" ? Math.ceil(min/2.54) : min} max={unit === "in" ? Math.floor(max/2.54) : max} step="any" required /></label>)}</div>
    </section>
    <section data-onboarding-step="3" hidden={step !== 3}>
      <h2>What do you enjoy wearing?</h2><p className="muted">Choose any that sound like you. You can change these later.</p>
      <ChoiceGroup title="Favourite colours" values={colors} selected={favoriteColors} onToggle={value => toggle(favoriteColors,value,setFavoriteColors)} />
      <ChoiceGroup title="What do you do or shop for?" values={hobbies} selected={selectedHobbies} onToggle={value => toggle(selectedHobbies,value,setSelectedHobbies)} />
    </section>
    <section data-onboarding-step="4" hidden={step !== 4}>
      <h2>How do you like your T-shirts to fit?</h2><p className="muted">We’ll use your choice when we suggest tees and tops.</p>
      <label>T-shirt fit<select name="tshirtFit" defaultValue="Regular" required><option>Regular</option><option>Relaxed</option><option>Oversized</option><option>Slim</option></select></label>
    </section>
    <section data-onboarding-step="5" hidden={step !== 5}>
      <h2>How do you like your trousers to fit?</h2><p className="muted">This helps us prioritise cuts that suit your style.</p>
      <label>Trousers fit<select name="trouserFit" defaultValue="Regular" required><option>Regular</option><option>Relaxed</option><option>Slim</option><option>Straight</option></select></label>
    </section>
    <div className="onboarding-actions">
      {step > 0 && <button className="secondary" type="button" disabled={busy} onClick={() => { setError(""); setStep(value => value - 1); }}>Back</button>}
      {step < steps.length - 1
        ? <button className="primary" type="button" onClick={next}>Next</button>
        : <button className="primary" type="button" disabled={busy} onClick={() => void finish()}>{busy ? "Saving your profile…" : "Finish and see my picks"}</button>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}

function ChoiceGroup({ title, values, selected, onToggle }: { title: string; values: string[]; selected: string[]; onToggle: (value: string) => void }) {
  return <fieldset className="onboarding-choice-group"><legend>{title}</legend><div className="onboarding-choices">{values.map(value => <button key={value} type="button" className={selected.includes(value) ? "selected" : ""} aria-pressed={selected.includes(value)} onClick={() => onToggle(value)}>{value}</button>)}</div></fieldset>;
}
