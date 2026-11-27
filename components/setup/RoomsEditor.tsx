"use client";

import { useState } from "react";
import { addableRoomTypes, roomTemplates } from "@/data/roomTemplates";
import { addRoom, moveRoom, removeRoom, renameRoom } from "@/lib/engine/propertyLayout";
import type { PropertyRoom, RoomType } from "@/types/mietproof";

interface RoomsEditorProps {
  rooms: PropertyRoom[];
  lockedSlugs: Set<string>;
  slugsWithPhotos: Set<string>;
  onChange: (rooms: PropertyRoom[]) => void;
}

export function RoomsEditor({ rooms, lockedSlugs, slugsWithPhotos, onChange }: RoomsEditorProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [adding, setAdding] = useState(false);
  const [customName, setCustomName] = useState("");
  const [notice, setNotice] = useState("");

  function startRename(room: PropertyRoom) {
    setEditing(room.slug);
    setDraftName(room.name);
  }

  function saveRename() {
    if (editing) onChange(renameRoom(rooms, editing, draftName));
    setEditing(null);
  }

  function remove(room: PropertyRoom) {
    if (lockedSlugs.has(room.slug)) {
      setNotice(`“${room.name}” is part of the locked Move-In record and can’t be removed.`);
      return;
    }
    if (slugsWithPhotos.has(room.slug) && !window.confirm(`“${room.name}” already has photos. Remove it from the list? The photos stay stored.`)) return;
    setNotice(`Removed “${room.name}”.`);
    onChange(removeRoom(rooms, room.slug));
  }

  function add(type: RoomType) {
    if (type === "other") return;
    onChange(addRoom(rooms, type));
    setAdding(false);
    setNotice(`Added ${roomTemplates[type].label.toLowerCase()}.`);
  }

  function addCustom() {
    onChange(addRoom(rooms, "other", customName || "Custom space"));
    setCustomName("");
    setAdding(false);
    setNotice("Added your custom space.");
  }

  return (
    <div className="rooms-editor">
      {rooms.length === 0 && <p className="notice">No rooms yet. Tap <strong>Add a room</strong> to build your layout.</p>}
      <ol className="room-list">
        {rooms.map((room, index) => (
          <li key={room.slug} className="room-row">
            <span className="room-emoji" aria-hidden="true">{roomTemplates[room.type].emoji}</span>
            <div className="room-main">
              {editing === room.slug ? (
                <form className="rename-form" onSubmit={(e) => { e.preventDefault(); saveRename(); }}>
                  <label className="visually-hidden" htmlFor={`rename-${room.slug}`}>Room name</label>
                  <input id={`rename-${room.slug}`} value={draftName} maxLength={60} autoFocus onChange={(e) => setDraftName(e.target.value)} />
                  <button className="primary-button" type="submit">Save</button>
                </form>
              ) : (
                <>
                  <strong>{room.name}</strong>
                  <span className="subtle">{roomTemplates[room.type].label}</span>
                </>
              )}
            </div>
            {editing !== room.slug && (
              <div className="room-actions">
                <button className="mini-button" type="button" onClick={() => startRename(room)}>Rename</button>
                <button className="mini-button" type="button" aria-label={`Move ${room.name} up`} disabled={index === 0} onClick={() => onChange(moveRoom(rooms, room.slug, -1))}>↑ Up</button>
                <button className="mini-button" type="button" aria-label={`Move ${room.name} down`} disabled={index === rooms.length - 1} onClick={() => onChange(moveRoom(rooms, room.slug, 1))}>↓ Down</button>
                <button className="mini-button danger" type="button" onClick={() => remove(room)}>Remove</button>
              </div>
            )}
          </li>
        ))}
      </ol>
      <p className="save-status" aria-live="polite">{notice}</p>

      {adding ? (
        <section className="add-room-panel">
          <h3>What do you want to add?</h3>
          <div className="option-grid compact">
            {addableRoomTypes.filter((t) => t !== "other").map((type) => (
              <button key={type} className="option-card" type="button" onClick={() => add(type)}>
                <span className="option-emoji" aria-hidden="true">{roomTemplates[type].emoji}</span>
                <span className="option-label">{roomTemplates[type].label}</span>
              </button>
            ))}
          </div>
          <form className="custom-room" onSubmit={(e) => { e.preventDefault(); addCustom(); }}>
            <label htmlFor="custom-room-name">Or add your own space</label>
            <div className="rename-form">
              <input id="custom-room-name" placeholder="e.g. Attic, Workshop" maxLength={60} value={customName} onChange={(e) => setCustomName(e.target.value)} />
              <button className="secondary-button" type="submit">Add</button>
            </div>
          </form>
          <button className="text-button" type="button" onClick={() => setAdding(false)}>Cancel</button>
        </section>
      ) : (
        <button className="secondary-button full-width" type="button" onClick={() => setAdding(true)}>+ Add a room</button>
      )}
    </div>
  );
}
