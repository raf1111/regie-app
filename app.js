/**
 * Regie-App — Hauptlogik
 * Pattern: IIFE mit sauberem Namespace, keine globalen Variablen.
 * Persistenz: IndexedDB (regie-db, Version 1)
 * Offline-fähig via Service Worker (sw.js)
 */

(function () {
  'use strict';

  // ================================================================
  // DATENBANK — IndexedDB Wrapper
  // ================================================================

  const DB_NAME = 'regie-db';
  const DB_VERSION = 1;
  let db = null;

  /** Öffnet die Datenbank, erstellt Stores beim ersten Mal. */
  function dbOpen() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const database = event.target.result;

        // Kunden-Store
        if (!database.objectStoreNames.contains('kunden')) {
          const kundenStore = database.createObjectStore('kunden', { keyPath: 'id' });
          kundenStore.createIndex('name', 'name', { unique: false });
        }

        // Einträge-Store
        if (!database.objectStoreNames.contains('eintraege')) {
          const eintraegeStore = database.createObjectStore('eintraege', { keyPath: 'id' });
          eintraegeStore.createIndex('kundeId', 'kundeId', { unique: false });
          eintraegeStore.createIndex('datum', 'datum', { unique: false });
        }
      };

      request.onsuccess = (event) => {
        db = event.target.result;
        resolve(db);
      };

      request.onerror = (event) => {
        reject(new Error('IndexedDB Fehler: ' + event.target.error));
      };
    });
  }

  /** Generisches Promise-Wrapper für IDB-Requests. */
  function idbRequest(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  /** Holt alle Datensätze aus einem Store. */
  function dbGetAll(storeName) {
    const tx = db.transaction(storeName, 'readonly');
    return idbRequest(tx.objectStore(storeName).getAll());
  }

  /** Legt einen Datensatz an oder überschreibt ihn (upsert). */
  function dbPut(storeName, data) {
    const tx = db.transaction(storeName, 'readwrite');
    return idbRequest(tx.objectStore(storeName).put(data));
  }

  /** Löscht einen Datensatz nach ID. */
  function dbDelete(storeName, id) {
    const tx = db.transaction(storeName, 'readwrite');
    return idbRequest(tx.objectStore(storeName).delete(id));
  }

  /** Holt alle Einträge eines bestimmten Kunden. */
  function dbGetEintraegeByKunde(kundeId) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('eintraege', 'readonly');
      const index = tx.objectStore('eintraege').index('kundeId');
      const request = index.getAll(kundeId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  /** Löscht alle Einträge eines Kunden (bulk). */
  function dbDeleteEintraegeByKunde(kundeId) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('eintraege', 'readwrite');
      const store = tx.objectStore('eintraege');
      const index = store.index('kundeId');
      const request = index.openCursor(kundeId);
      request.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          store.delete(cursor.primaryKey);
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  // ================================================================
  // HILFSFUNKTIONEN
  // ================================================================

  /** Erzeugt eine einfache UUID v4. */
  function uuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  /** Heutiges Datum als YYYY-MM-DD. */
  function heuteDatum() {
    return new Date().toISOString().slice(0, 10);
  }

  /** Aktuelle Zeit als HH:MM, auf nächste Viertelstunde gerundet. */
  function jetztZeit() {
    const jetzt = new Date();
    // setMinutes(>59) rollt automatisch Stunde/Tag weiter
    jetzt.setMinutes(Math.round(jetzt.getMinutes() / 15) * 15);
    jetzt.setSeconds(0);
    return jetzt.getHours().toString().padStart(2, '0') + ':' + jetzt.getMinutes().toString().padStart(2, '0');
  }

  /** HTML für Zeit-Picker: zwei Selects (Stunde 00-23, Minute 00/15/30/45). */
  function zeitPickerHTML(idPrefix, wert) {
    let hh = '', mm = '';
    if (wert && wert.includes(':')) {
      const [h, m] = wert.split(':');
      const hNum = parseInt(h, 10);
      const mNum = parseInt(m, 10);
      if (!isNaN(hNum) && !isNaN(mNum)) {
        // Alte Einträge mit krummen Minuten → auf nächste Viertelstunde runden
        const d = new Date(2000, 0, 1, hNum, mNum);
        d.setMinutes(Math.round(d.getMinutes() / 15) * 15);
        hh = d.getHours().toString().padStart(2, '0');
        mm = d.getMinutes().toString().padStart(2, '0');
      }
    }
    let stundenOpts = '<option value="">--</option>';
    for (let h = 0; h < 24; h++) {
      const v = h.toString().padStart(2, '0');
      stundenOpts += `<option value="${v}"${v === hh ? ' selected' : ''}>${v}</option>`;
    }
    let minutenOpts = '<option value="">--</option>';
    ['00', '15', '30', '45'].forEach((v) => {
      minutenOpts += `<option value="${v}"${v === mm ? ' selected' : ''}>${v}</option>`;
    });
    return `
      <div class="zeit-picker">
        <select id="${idPrefix}-h" aria-label="Stunde">${stundenOpts}</select>
        <span class="zeit-trenner">:</span>
        <select id="${idPrefix}-m" aria-label="Minute">${minutenOpts}</select>
      </div>
    `;
  }

  /** Wert eines Zeit-Pickers zu HH:MM zusammenbauen (oder '' wenn unvollständig). */
  function zeitPickerLesen(root, idPrefix) {
    const h = root.querySelector(`#${idPrefix}-h`).value;
    const m = root.querySelector(`#${idPrefix}-m`).value;
    if (!h || !m) return '';
    return `${h}:${m}`;
  }

  /** YYYY-MM-DD → DD.MM.YYYY (Deutsch). */
  function datumFormatieren(iso) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    return `${d}.${m}.${y}`;
  }

  /** Datum schön für Gruppen-Header (z.B. "Donnerstag, 24.04.2026"). */
  function datumLang(iso) {
    if (!iso) return '';
    const datum = new Date(iso + 'T12:00:00'); // T12 vermeidet Timezone-Offset-Fallstricke
    return datum.toLocaleDateString('de-AT', {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  /** Formatiert einen Eintrag als Textzeile: "DD.MM.YYYY  HH:MM–HH:MM   Text" */
  function eintragAlsText(eintrag) {
    const datum = datumFormatieren(eintrag.datum);
    const zeitVon = eintrag.zeitVon || '--:--';
    const zeitBis = eintrag.zeitBis ? eintrag.zeitBis : '';
    const zeitSpanne = zeitBis ? `${zeitVon}–${zeitBis}` : `${zeitVon}–     `;
    const text = eintrag.text || '';
    return `${datum}  ${zeitSpanne}   ${text}`;
  }

  /** Zeigt kurzen Toast unten. */
  let toastTimer = null;
  function toast(nachricht) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = nachricht;
    el.classList.add('sichtbar');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('sichtbar');
    }, 2200);
  }

  /** Kopiert Text via Clipboard API, zeigt Toast. */
  async function kopieren(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Kopiert ✓');
    } catch {
      // Fallback für ältere Browser / restriktive Kontexte
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;opacity:0;left:-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        toast('Kopiert ✓');
      } catch {
        toast('Kopieren fehlgeschlagen ✗');
      }
    }
  }

  // ================================================================
  // GLOBALER ZUSTAND (lokal, nur im IIFE)
  // ================================================================

  const state = {
    ansicht: 'start',        // 'start' | 'detail' | 'einstellungen'
    aktuellerKundeId: null,
    kunden: [],
    eintraege: [],           // Einträge des aktuellen Kunden
  };

  // ================================================================
  // ROUTER — Ansichten wechseln
  // ================================================================

  async function zeigeStart() {
    state.ansicht = 'start';
    state.aktuellerKundeId = null;

    try {
      state.kunden = await dbGetAll('kunden');
    } catch (err) {
      fehlerAnzeigen('Kunden konnten nicht geladen werden: ' + err.message);
      return;
    }

    // Kunden nach Name sortieren
    state.kunden.sort((a, b) => a.name.localeCompare(b.name, 'de'));

    renderHeader('Regie', false, true);
    renderStartseite();
    fabAktualisieren(false); // kein FAB auf Startseite
  }

  async function zeigeDetail(kundeId) {
    state.ansicht = 'detail';
    state.aktuellerKundeId = kundeId;

    const kunde = state.kunden.find((k) => k.id === kundeId);
    if (!kunde) {
      zeigeStart();
      return;
    }

    try {
      state.eintraege = await dbGetEintraegeByKunde(kundeId);
    } catch (err) {
      fehlerAnzeigen('Einträge konnten nicht geladen werden: ' + err.message);
      return;
    }

    renderHeader(kunde.name, true, false);
    renderDetailseite(kunde);
    fabAktualisieren(true);
  }

  function zeigeEinstellungen() {
    state.ansicht = 'einstellungen';
    renderHeader('Einstellungen', true, false);
    renderEinstellungen();
    fabAktualisieren(false);
  }

  // ================================================================
  // RENDER-FUNKTIONEN
  // ================================================================

  function renderHeader(titel, zeigeZurueck, zeigeSettings) {
    document.getElementById('header-titel').textContent = titel;
    document.getElementById('btn-zurueck').classList.toggle('versteckt', !zeigeZurueck);
    document.getElementById('btn-settings').classList.toggle('versteckt', !zeigeSettings);
  }

  function fabAktualisieren(sichtbar) {
    document.getElementById('fab').classList.toggle('versteckt', !sichtbar);
  }

  /** Rendert die Startseite: Neuer-Kunde-Formular + Kundenliste. */
  function renderStartseite() {
    const main = document.getElementById('main-content');
    main.innerHTML = '';

    // Neuer-Kunde-Bereich
    const form = document.createElement('div');
    form.className = 'neuer-kunde-form';
    form.innerHTML = `
      <input type="text" id="neuer-kunde-input" placeholder="Neuer Kunde" maxlength="120" autocomplete="off" />
      <button class="btn btn-primary" id="btn-kunde-anlegen">+ Anlegen</button>
    `;
    main.appendChild(form);

    // Kundenliste
    const liste = document.createElement('div');
    liste.className = 'kunden-liste';
    main.appendChild(liste);

    if (state.kunden.length === 0) {
      liste.innerHTML = `
        <div class="kunden-liste-leer">
          <span class="leer-icon">📋</span>
          Noch keine Kunden angelegt.<br>Füge oben deinen ersten Kunden hinzu.
        </div>`;
    } else {
      state.kunden.forEach((kunde) => {
        liste.appendChild(kundenKarteErstellen(kunde));
      });
    }

    // Event-Listener
    const input = document.getElementById('neuer-kunde-input');
    const btnAnlegen = document.getElementById('btn-kunde-anlegen');

    btnAnlegen.addEventListener('click', () => kundeAnlegen(input));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') kundeAnlegen(input);
    });
  }

  /** Erstellt eine einzelne Kunden-Karte als DOM-Element. */
  function kundenKarteErstellen(kunde) {
    const karte = document.createElement('div');
    karte.className = 'kunden-karte';
    karte.setAttribute('role', 'button');
    karte.setAttribute('tabindex', '0');
    karte.setAttribute('aria-label', `Kunde ${kunde.name} öffnen`);

    const info = document.createElement('div');
    info.style.flex = '1';
    info.innerHTML = `
      <div class="kunden-karte-name">${escHtml(kunde.name)}</div>
      <div class="kunden-karte-meta">erstellt ${datumFormatieren(kunde.createdAt.slice(0, 10))}</div>
    `;

    const actions = document.createElement('div');
    actions.className = 'kunden-karte-actions';
    actions.innerHTML = `
      <button class="btn-icon" title="Umbenennen" aria-label="Kunde umbenennen">✏️</button>
      <button class="btn-icon" title="Löschen" aria-label="Kunde löschen">🗑️</button>
    `;

    karte.appendChild(info);
    karte.appendChild(actions);

    // Klick auf Karte → Detail
    const oeffnen = () => zeigeDetail(kunde.id);
    info.addEventListener('click', oeffnen);
    karte.addEventListener('keydown', (e) => { if (e.key === 'Enter') oeffnen(); });

    // Umbenennen
    actions.querySelector('button:first-child').addEventListener('click', (e) => {
      e.stopPropagation();
      kundeUmbenennenDialog(kunde);
    });

    // Löschen
    actions.querySelector('button:last-child').addEventListener('click', (e) => {
      e.stopPropagation();
      kundeLoeschenDialog(kunde);
    });

    return karte;
  }

  /** Rendert die Detailseite eines Kunden mit allen Einträgen. */
  function renderDetailseite(kunde) {
    const main = document.getElementById('main-content');
    main.innerHTML = '';

    // Senden-Bar
    const bar = document.createElement('div');
    bar.className = 'alles-kopieren-bar';
    bar.innerHTML = `
      <span>Alle Einträge dieses Kunden</span>
      <button class="btn btn-sm btn-primary" id="btn-senden">📤 Senden</button>
    `;
    main.appendChild(bar);

    bar.querySelector('#btn-senden').addEventListener('click', () => {
      alleEintraegeSenden();
    });

    if (state.eintraege.length === 0) {
      main.innerHTML += `
        <div class="detail-leer">
          <span class="leer-icon">📝</span>
          Noch keine Einträge.<br>Tippe auf + unten rechts.
        </div>`;
      return;
    }

    // Einträge nach Datum gruppieren
    const gruppen = eintraegeGruppieren(state.eintraege);

    // Neuester Tag zuerst
    const daten = Object.keys(gruppen).sort((a, b) => b.localeCompare(a));

    daten.forEach((datum) => {
      const eintraege = gruppen[datum]; // bereits nach zeitVon sortiert

      const gruppe = document.createElement('div');
      gruppe.className = 'tages-gruppe';

      // Tages-Header
      const header = document.createElement('div');
      header.className = 'tages-header';
      header.innerHTML = `
        <div class="tages-datum">${datumLang(datum)}</div>
        <button class="btn btn-sm btn-secondary btn-copy-tag" title="Tag kopieren" data-datum="${datum}">📋 Tag kopieren</button>
      `;
      gruppe.appendChild(header);

      header.querySelector('.btn-copy-tag').addEventListener('click', () => {
        tagKopieren(datum, eintraege);
      });

      // Eintrags-Karten
      eintraege.forEach((eintrag) => {
        gruppe.appendChild(eintragKarteErstellen(eintrag));
      });

      main.appendChild(gruppe);
    });
  }

  /** Erstellt eine Eintrags-Karte als DOM-Element. */
  function eintragKarteErstellen(eintrag) {
    const karte = document.createElement('div');
    karte.className = 'eintrag-karte';
    karte.dataset.id = eintrag.id;

    const zeitAnzeige = eintrag.zeitBis
      ? `${eintrag.zeitVon} – ${eintrag.zeitBis}`
      : `${eintrag.zeitVon || '--:--'} –`;

    karte.innerHTML = `
      <div class="eintrag-karte-header">
        <div class="eintrag-zeit">${escHtml(zeitAnzeige)}</div>
        <div class="eintrag-karte-actions">
          <button class="btn-icon" title="Kopieren" aria-label="Eintrag kopieren">📋</button>
          <button class="btn-icon" title="Bearbeiten" aria-label="Eintrag bearbeiten">✏️</button>
          <button class="btn-icon" title="Löschen" aria-label="Eintrag löschen">🗑️</button>
        </div>
      </div>
      <div class="eintrag-text">${escHtml(eintrag.text || '')}</div>
    `;

    const [btnKopieren, btnBearbeiten, btnLoeschen] = karte.querySelectorAll('.eintrag-karte-actions button');

    btnKopieren.addEventListener('click', () => kopieren(eintragAlsText(eintrag)));
    btnBearbeiten.addEventListener('click', () => eintragBearbeitenDialog(eintrag));
    btnLoeschen.addEventListener('click', () => eintragLoeschenDialog(eintrag));

    return karte;
  }

  /** Rendert die Einstellungen-Seite. */
  function renderEinstellungen() {
    const main = document.getElementById('main-content');
    main.innerHTML = `
      <div class="settings-section">
        <h2>Backup &amp; Datensicherung</h2>

        <div class="hinweis-box warnung" style="margin-bottom: 16px;">
          ⚠️ <strong>Wichtig:</strong> iOS und Android können den Web-Speicher (IndexedDB) unter bestimmten Umständen löschen — z.&nbsp;B. nach langer Inaktivität oder bei Speichermangel. Lege regelmäßig (mindestens monatlich) ein Backup an und speichere es sicher ab!
        </div>

        <div class="settings-row">
          <div class="settings-row-info">
            <strong>Backup exportieren</strong>
            <small>Alle Kunden &amp; Einträge als JSON-Datei herunterladen</small>
          </div>
          <button class="btn btn-primary btn-sm" id="btn-export">⬇ Export</button>
        </div>

        <div class="settings-row">
          <div class="settings-row-info">
            <strong>Backup importieren</strong>
            <small>JSON-Backup einlesen, Duplikate werden übersprungen</small>
          </div>
          <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
            ⬆ Import
            <input type="file" id="import-input" accept=".json,application/json" class="sr-only" />
          </label>
        </div>

        <div class="hinweis-box" style="margin-top: 12px;">
          Import <em>mergt</em> die Daten — bestehende Einträge bleiben erhalten. Nur wirklich neue Einträge (andere ID) werden hinzugefügt.
        </div>
      </div>

      <div class="settings-section">
        <h2>Info</h2>
        <div class="settings-row">
          <div class="settings-row-info">
            <strong>Regie-App</strong>
            <small>Version 1.0 &bull; Offline-fähige PWA</small>
          </div>
        </div>
      </div>
    `;

    document.getElementById('btn-export').addEventListener('click', backupExportieren);
    document.getElementById('import-input').addEventListener('change', backupImportieren);
  }

  // ================================================================
  // KUNDEN-CRUD
  // ================================================================

  async function kundeAnlegen(input) {
    const name = input.value.trim();
    if (!name) {
      input.focus();
      return;
    }

    const neuerKunde = {
      id: uuid(),
      name,
      createdAt: new Date().toISOString(),
    };

    try {
      await dbPut('kunden', neuerKunde);
      input.value = '';
      state.kunden.push(neuerKunde);
      state.kunden.sort((a, b) => a.name.localeCompare(b.name, 'de'));
      renderStartseite(); // Neuaufbau
      toast(`Kunde "${name}" angelegt`);
    } catch (err) {
      fehlerAnzeigen('Kunde konnte nicht gespeichert werden: ' + err.message);
    }
  }

  function kundeUmbenennenDialog(kunde) {
    const modal = modalErstellen({
      titel: 'Kunde umbenennen',
      inhalt: `
        <div class="form-group">
          <label for="rename-input">Neuer Name</label>
          <input type="text" id="rename-input" value="${escHtml(kunde.name)}" maxlength="120" autocomplete="off" />
        </div>
      `,
      aktionen: [
        { text: 'Abbrechen', klasse: 'btn-secondary', aktion: 'schliessen' },
        { text: 'Speichern', klasse: 'btn-primary', aktion: 'speichern' },
      ],
    });

    const input = modal.querySelector('#rename-input');
    input.focus();
    input.select();

    modal.querySelector('[data-aktion="speichern"]').addEventListener('click', async () => {
      const neuerName = input.value.trim();
      if (!neuerName) return;

      try {
        const aktualisiertKunde = { ...kunde, name: neuerName };
        await dbPut('kunden', aktualisiertKunde);
        const idx = state.kunden.findIndex((k) => k.id === kunde.id);
        if (idx !== -1) state.kunden[idx] = aktualisiertKunde;
        state.kunden.sort((a, b) => a.name.localeCompare(b.name, 'de'));
        modalSchliessen();
        renderStartseite();
        toast('Umbenannt ✓');
      } catch (err) {
        fehlerAnzeigen('Umbenennen fehlgeschlagen: ' + err.message);
      }
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') modal.querySelector('[data-aktion="speichern"]').click();
    });
  }

  function kundeLoeschenDialog(kunde) {
    bestaetigen({
      titel: 'Kunde löschen?',
      text: `"${kunde.name}" und alle zugehörigen Einträge werden unwiderruflich gelöscht.`,
      bestaetigenText: 'Löschen',
      gefaehrlich: true,
      callback: async () => {
        try {
          await dbDeleteEintraegeByKunde(kunde.id);
          await dbDelete('kunden', kunde.id);
          state.kunden = state.kunden.filter((k) => k.id !== kunde.id);
          renderStartseite();
          toast('Gelöscht ✓');
        } catch (err) {
          fehlerAnzeigen('Löschen fehlgeschlagen: ' + err.message);
        }
      },
    });
  }

  // ================================================================
  // EINTRÄGE-CRUD
  // ================================================================

  function neuerEintragDialog() {
    const heute = heuteDatum();
    const jetzt = jetztZeit();

    const modal = modalErstellen({
      titel: 'Neuer Eintrag',
      inhalt: `
        <div class="form-group">
          <label for="e-datum">Datum</label>
          <input type="date" id="e-datum" value="${heute}" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Zeit von</label>
            ${zeitPickerHTML('e-von', jetzt)}
          </div>
          <div class="form-group">
            <label>Zeit bis</label>
            ${zeitPickerHTML('e-bis', '')}
          </div>
        </div>
        <div class="form-group">
          <label for="e-text">Notiz / Tätigkeit</label>
          <textarea id="e-text" placeholder="Was wurde gemacht …"></textarea>
        </div>
      `,
      aktionen: [
        { text: 'Abbrechen', klasse: 'btn-secondary', aktion: 'schliessen' },
        { text: 'Speichern', klasse: 'btn-primary', aktion: 'speichern' },
      ],
    });

    // Focus auf Textarea für schnelle Eingabe
    setTimeout(() => modal.querySelector('#e-text').focus(), 100);

    modal.querySelector('[data-aktion="speichern"]').addEventListener('click', async () => {
      const datum = modal.querySelector('#e-datum').value;
      const zeitVon = zeitPickerLesen(modal, 'e-von');
      const zeitBis = zeitPickerLesen(modal, 'e-bis');
      const text = modal.querySelector('#e-text').value.trim();

      if (!datum) {
        modal.querySelector('#e-datum').focus();
        return;
      }

      const eintrag = {
        id: uuid(),
        kundeId: state.aktuellerKundeId,
        datum,
        zeitVon,
        zeitBis,
        text,
        createdAt: new Date().toISOString(),
      };

      try {
        await dbPut('eintraege', eintrag);
        state.eintraege.push(eintrag);
        modalSchliessen();
        const kunde = state.kunden.find((k) => k.id === state.aktuellerKundeId);
        renderDetailseite(kunde);
        toast('Eintrag gespeichert ✓');
      } catch (err) {
        fehlerAnzeigen('Eintrag konnte nicht gespeichert werden: ' + err.message);
      }
    });
  }

  function eintragBearbeitenDialog(eintrag) {
    const modal = modalErstellen({
      titel: 'Eintrag bearbeiten',
      inhalt: `
        <div class="form-group">
          <label for="e-datum">Datum</label>
          <input type="date" id="e-datum" value="${eintrag.datum || ''}" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Zeit von</label>
            ${zeitPickerHTML('e-von', eintrag.zeitVon || '')}
          </div>
          <div class="form-group">
            <label>Zeit bis</label>
            ${zeitPickerHTML('e-bis', eintrag.zeitBis || '')}
          </div>
        </div>
        <div class="form-group">
          <label for="e-text">Notiz / Tätigkeit</label>
          <textarea id="e-text">${escHtml(eintrag.text || '')}</textarea>
        </div>
      `,
      aktionen: [
        { text: 'Abbrechen', klasse: 'btn-secondary', aktion: 'schliessen' },
        { text: 'Speichern', klasse: 'btn-primary', aktion: 'speichern' },
      ],
    });

    modal.querySelector('[data-aktion="speichern"]').addEventListener('click', async () => {
      const datum = modal.querySelector('#e-datum').value;
      const zeitVon = zeitPickerLesen(modal, 'e-von');
      const zeitBis = zeitPickerLesen(modal, 'e-bis');
      const text = modal.querySelector('#e-text').value.trim();

      const aktualisiertEintrag = { ...eintrag, datum, zeitVon, zeitBis, text };

      try {
        await dbPut('eintraege', aktualisiertEintrag);
        const idx = state.eintraege.findIndex((e) => e.id === eintrag.id);
        if (idx !== -1) state.eintraege[idx] = aktualisiertEintrag;
        modalSchliessen();
        const kunde = state.kunden.find((k) => k.id === state.aktuellerKundeId);
        renderDetailseite(kunde);
        toast('Gespeichert ✓');
      } catch (err) {
        fehlerAnzeigen('Speichern fehlgeschlagen: ' + err.message);
      }
    });
  }

  function eintragLoeschenDialog(eintrag) {
    bestaetigen({
      titel: 'Eintrag löschen?',
      text: `Eintrag vom ${datumFormatieren(eintrag.datum)} wird unwiderruflich gelöscht.`,
      bestaetigenText: 'Löschen',
      gefaehrlich: true,
      callback: async () => {
        try {
          await dbDelete('eintraege', eintrag.id);
          state.eintraege = state.eintraege.filter((e) => e.id !== eintrag.id);
          const kunde = state.kunden.find((k) => k.id === state.aktuellerKundeId);
          renderDetailseite(kunde);
          toast('Eintrag gelöscht ✓');
        } catch (err) {
          fehlerAnzeigen('Löschen fehlgeschlagen: ' + err.message);
        }
      },
    });
  }

  // ================================================================
  // KOPIERFUNKTIONEN
  // ================================================================

  /** Gruppiert Einträge nach Datum, sortiert innerhalb nach zeitVon. */
  function eintraegeGruppieren(eintraege) {
    const gruppen = {};
    eintraege.forEach((e) => {
      const d = e.datum || 'unbekannt';
      if (!gruppen[d]) gruppen[d] = [];
      gruppen[d].push(e);
    });
    // Innerhalb jedes Tages nach zeitVon sortieren
    Object.values(gruppen).forEach((gruppe) => {
      gruppe.sort((a, b) => (a.zeitVon || '').localeCompare(b.zeitVon || ''));
    });
    return gruppen;
  }

  function tagKopieren(datum, eintraege) {
    const zeilen = eintraege.map((e) => eintragAlsText(e));
    kopieren(zeilen.join('\n'));
  }

  /** Escapt einen Wert für CSV (Trennzeichen ; — DACH-Excel-Default). */
  function csvEscape(val) {
    const s = String(val ?? '');
    if (/[";\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  /** Macht aus dem Kundennamen einen dateisystem-tauglichen Namen. */
  function dateinameSicher(name) {
    return name.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Kunde';
  }

  async function alleEintraegeSenden() {
    if (state.eintraege.length === 0) {
      toast('Keine Einträge vorhanden');
      return;
    }

    const kunde = state.kunden.find((k) => k.id === state.aktuellerKundeId);
    const kundenName = kunde ? kunde.name : 'Unbekannt';

    const zeilen = [];
    zeilen.push(`Projekt:;${csvEscape(kundenName)}`);
    zeilen.push('');
    zeilen.push(['Datum', 'Zeit von', 'Zeit bis', 'Tätigkeit'].map(csvEscape).join(';'));

    const gruppen = eintraegeGruppieren(state.eintraege);
    const daten = Object.keys(gruppen).sort((a, b) => a.localeCompare(b));
    daten.forEach((datum) => {
      gruppen[datum].forEach((e) => {
        zeilen.push([
          datumFormatieren(e.datum),
          e.zeitVon || '',
          e.zeitBis || '',
          e.text || '',
        ].map(csvEscape).join(';'));
      });
    });

    // BOM, damit Excel UTF-8 erkennt; CRLF, weil Excel das mag
    const csv = '﻿' + zeilen.join('\r\n');
    const dateiname = `Protokoll-${dateinameSicher(kundenName)}-${heuteDatum()}.csv`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const datei = new File([blob], dateiname, { type: 'text/csv' });

    // iOS-Teilen-Menü (Mail, WhatsApp, …) wenn verfügbar
    if (navigator.canShare && navigator.canShare({ files: [datei] })) {
      try {
        await navigator.share({
          files: [datei],
          title: `Protokoll ${kundenName}`,
          text: `Protokoll für ${kundenName}`,
        });
        return;
      } catch (err) {
        if (err.name === 'AbortError') return;
        // sonst auf Download zurückfallen
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = dateiname;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast(`"${dateiname}" gespeichert`);
  }

  // ================================================================
  // BACKUP — EXPORT & IMPORT
  // ================================================================

  async function backupExportieren() {
    try {
      const kunden = await dbGetAll('kunden');
      const eintraege = await dbGetAll('eintraege');

      const backup = {
        version: 1,
        exportiert: new Date().toISOString(),
        kunden,
        eintraege,
      };

      const json = JSON.stringify(backup, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);

      const dateiname = `regie-backup-${heuteDatum()}.json`;
      const a = document.createElement('a');
      a.href = url;
      a.download = dateiname;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast(`Backup "${dateiname}" exportiert ✓`);
    } catch (err) {
      fehlerAnzeigen('Export fehlgeschlagen: ' + err.message);
    }
  }

  async function backupImportieren(event) {
    const datei = event.target.files[0];
    if (!datei) return;

    // Input zurücksetzen, damit der User erneut dieselbe Datei laden kann
    event.target.value = '';

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const backup = JSON.parse(e.target.result);

        if (!backup.kunden || !backup.eintraege) {
          fehlerAnzeigen('Ungültiges Backup-Format: kunden oder eintraege fehlen.');
          return;
        }

        // Bestehende IDs laden, um Duplikate zu erkennen
        const vorhandeneKunden = await dbGetAll('kunden');
        const vorhandeneEintraege = await dbGetAll('eintraege');
        const kundenIds = new Set(vorhandeneKunden.map((k) => k.id));
        const eintraegeIds = new Set(vorhandeneEintraege.map((e) => e.id));

        let neueKunden = 0;
        let neueEintraege = 0;

        // Kunden mergen
        for (const kunde of backup.kunden) {
          if (!kundenIds.has(kunde.id)) {
            await dbPut('kunden', kunde);
            neueKunden++;
          }
        }

        // Einträge mergen
        for (const eintrag of backup.eintraege) {
          if (!eintraegeIds.has(eintrag.id)) {
            await dbPut('eintraege', eintrag);
            neueEintraege++;
          }
        }

        toast(`Import: ${neueKunden} Kunden, ${neueEintraege} Einträge hinzugefügt`);

        // Startseite neu laden
        await zeigeStart();
      } catch (err) {
        fehlerAnzeigen('Import fehlgeschlagen: ' + err.message);
      }
    };

    reader.readAsText(datei);
  }

  // ================================================================
  // MODALS & DIALOGE
  // ================================================================

  /**
   * Erstellt und zeigt ein Modal.
   * @returns {HTMLElement} Das Modal-Element (für weitere Event-Listener).
   */
  function modalErstellen({ titel, inhalt, aktionen }) {
    // Bestehende Modals schließen
    modalSchliessen();

    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.id = 'aktives-modal';

    const aktionenHtml = aktionen.map((a) =>
      `<button class="btn ${a.klasse}" data-aktion="${a.aktion}">${a.text}</button>`
    ).join('');

    overlay.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <div class="modal-title">${titel}</div>
        ${inhalt}
        <div class="modal-actions">${aktionenHtml}</div>
      </div>
    `;

    document.body.appendChild(overlay);

    // Schließen via Overlay-Klick
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) modalSchliessen();
    });

    // Schließen via Abbrechen-Button
    overlay.querySelector('[data-aktion="schliessen"]')?.addEventListener('click', modalSchliessen);

    // ESC-Taste
    const escHandler = (e) => {
      if (e.key === 'Escape') {
        modalSchliessen();
        document.removeEventListener('keydown', escHandler);
      }
    };
    document.addEventListener('keydown', escHandler);

    return overlay.querySelector('.modal');
  }

  function modalSchliessen() {
    const altes = document.getElementById('aktives-modal');
    if (altes) altes.remove();
  }

  /**
   * Zeigt einen Bestätigungs-Dialog.
   */
  function bestaetigen({ titel, text, bestaetigenText = 'OK', gefaehrlich = false, callback }) {
    const overlay = document.createElement('div');
    overlay.className = 'confirm-overlay';

    overlay.innerHTML = `
      <div class="confirm-dialog">
        <h3>${titel}</h3>
        <p>${text}</p>
        <div class="confirm-actions">
          <button class="btn btn-secondary" id="btn-confirm-nein">Abbrechen</button>
          <button class="btn ${gefaehrlich ? 'btn-danger' : 'btn-primary'}" id="btn-confirm-ja">${bestaetigenText}</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const schliessen = () => overlay.remove();

    overlay.querySelector('#btn-confirm-nein').addEventListener('click', schliessen);
    overlay.querySelector('#btn-confirm-ja').addEventListener('click', () => {
      schliessen();
      callback();
    });

    overlay.addEventListener('click', (e) => { if (e.target === overlay) schliessen(); });
  }

  // ================================================================
  // FEHLERBEHANDLUNG
  // ================================================================

  function fehlerAnzeigen(nachricht) {
    console.error('Regie-App Fehler:', nachricht);
    const overlay = document.createElement('div');
    overlay.className = 'confirm-overlay';
    overlay.innerHTML = `
      <div class="confirm-dialog">
        <h3>Fehler</h3>
        <p style="color: var(--danger);">${escHtml(nachricht)}</p>
        <div class="confirm-actions">
          <button class="btn btn-primary" id="btn-fehler-ok">OK</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector('#btn-fehler-ok').addEventListener('click', () => overlay.remove());
  }

  // ================================================================
  // XSS-SCHUTZ
  // ================================================================

  function escHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ================================================================
  // SERVICE WORKER REGISTRIERUNG
  // ================================================================

  function serviceWorkerRegistrieren() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('./sw.js')
        .then((reg) => {
          console.log('Service Worker registriert:', reg.scope);
        })
        .catch((err) => {
          console.warn('Service Worker konnte nicht registriert werden:', err);
          // Kein kritischer Fehler — App funktioniert auch ohne SW (nur nicht offline)
        });
    }
  }

  // ================================================================
  // PNG-ICON GENERIERUNG (einmalig, beim ersten Aufruf)
  // Im Browser, via Canvas — ohne externe Tools.
  // Erzeugt icon-192.png und icon-512.png als Download NICHT automatisch,
  // sondern nur wenn manuell angefordert (button in Einstellungen, optional).
  // ================================================================

  /** Erzeugt PNG-Icons aus dem SVG und speichert sie. Wird beim App-Start gerufen. */
  function iconsPngErzeugen() {
    // Nur wenn die Icons noch nicht existieren (heuristisch: prüfen nicht möglich ohne Server)
    // Deshalb: einmalig beim ersten Load via localStorage-Flag
    if (localStorage.getItem('regie-icons-erzeugt')) return;

    const svgUrl = './icon.svg';
    const groessen = [
      { size: 192, name: 'icon-192.png' },
      { size: 512, name: 'icon-512.png' },
      { size: 180, name: 'apple-touch-icon.png' },
    ];

    const img = new Image();
    img.onload = () => {
      groessen.forEach(({ size, name }) => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, size, size);
        canvas.toBlob((blob) => {
          if (!blob) return;
          // Automatischer Download der Icons (nur einmalig, für den Entwickler)
          // Im Produktionsbetrieb kann dieser Block entfernt werden
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = name;
          // Kein automatischer Klick — Icons werden NUR heruntergeladen wenn explizit angefordert
          // (Vermeidet unerwartete Downloads beim Endnutzer)
        }, 'image/png');
      });
      localStorage.setItem('regie-icons-erzeugt', '1');
    };
    img.src = svgUrl;
  }

  // ================================================================
  // INITIALISIERUNG
  // ================================================================

  async function init() {
    // Loading-Anzeige während DB-Init
    const main = document.getElementById('main-content');
    main.innerHTML = '<div class="lade-spinner">Wird geladen …</div>';

    try {
      await dbOpen();
    } catch (err) {
      main.innerHTML = `
        <div style="padding: 32px; text-align: center; color: var(--danger);">
          <strong>Datenbankfehler</strong><br><br>
          ${escHtml(err.message)}<br><br>
          <small>Bitte stelle sicher, dass der Browser IndexedDB unterstützt und nicht im privaten Modus läuft.</small>
        </div>
      `;
      return;
    }

    // Header-Buttons verdrahten
    document.getElementById('btn-zurueck').addEventListener('click', () => {
      if (state.ansicht === 'detail') zeigeStart();
      else if (state.ansicht === 'einstellungen') zeigeStart();
    });

    document.getElementById('btn-settings').addEventListener('click', zeigeEinstellungen);

    // FAB verdrahten
    document.getElementById('fab').addEventListener('click', () => {
      if (state.ansicht === 'detail') neuerEintragDialog();
    });

    // Service Worker
    serviceWorkerRegistrieren();

    // Startseite anzeigen
    await zeigeStart();
  }

  // App starten wenn DOM bereit
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
