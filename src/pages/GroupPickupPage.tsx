import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";

interface GroupPickupInfo {
  groupName: string;
  checkIn: string;
  checkOut: string;
  bedsHeld: number;
  bedsPickedUp: number;
  remainingBeds: number;
  allotmentStatus: string;
}

export const GroupPickupPage: React.FC = () => {
  const { code = "" } = useParams<{ code: string }>();
  const [info, setInfo] = useState<GroupPickupInfo | null>(null);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [beds, setBeds] = useState(1);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code) return;
    fetch(`/api/hostel/group-pickup/${encodeURIComponent(code)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Not found"))))
      .then((data: GroupPickupInfo) => setInfo(data))
      .catch(() => setError("Group pickup link not found or expired."));
  }, [code]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/hostel/group-pickup/${encodeURIComponent(code)}/book`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guestName, guestEmail, guestPhone, beds }),
    });
    if (!res.ok) {
      setError("Could not claim beds from this allotment.");
      return;
    }
    const data = await res.json();
    setMessage(`Reserved ${data.bedsBooked} bed(s). ${data.remainingBeds} bed(s) remaining in group.`);
    if (info) setInfo({ ...info, remainingBeds: data.remainingBeds, bedsPickedUp: info.bedsPickedUp + beds });
  };

  return (
    <div style={{ maxWidth: 480, margin: "2rem auto", padding: "1rem" }} data-testid="group-pickup-page">
      <h1>Group Bed Pickup</h1>
      {error && <p role="alert" style={{ color: "crimson" }}>{error}</p>}
      {message && <p role="status" style={{ color: "green" }}>{message}</p>}
      {info && (
        <form onSubmit={(e) => void handleBook(e)}>
          <p><strong>{info.groupName}</strong></p>
          <p>{info.checkIn} to {info.checkOut} · {info.remainingBeds} bed(s) left</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <input placeholder="Your full name" value={guestName} onChange={(e) => setGuestName(e.target.value)} required />
            <input placeholder="Email" type="email" value={guestEmail} onChange={(e) => setGuestEmail(e.target.value)} />
            <input placeholder="Phone" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} />
            <input type="number" min={1} max={Math.max(1, info.remainingBeds)} value={beds} onChange={(e) => setBeds(Number(e.target.value))} />
            <button type="submit" disabled={info.remainingBeds <= 0}>Book bed from group</button>
          </div>
        </form>
      )}
    </div>
  );
};

export default GroupPickupPage;
