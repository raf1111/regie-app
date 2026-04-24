# Regie-App

Einfache App zum Aufzeichnen von Arbeitszeiten beim Kunden — Zeit-von, Zeit-bis, Notiz.
Läuft direkt im Browser am iPhone oder Android, kein App-Store nötig.

---

## Installation am iPhone (2 Minuten)

1. **Link öffnen** — im **Safari** (nicht Chrome, wegen „Home-Screen"-Funktion)
2. **Teilen-Symbol** antippen (Quadrat mit Pfeil nach oben, unten mittig)
3. Nach unten scrollen → **„Zum Home-Bildschirm"**
4. **Hinzufügen** rechts oben

Die App erscheint jetzt als eigenes Icon am Home-Bildschirm — einfach antippen wie jede andere App. Funktioniert auch **offline** auf der Baustelle.

## Installation am Android

1. **Link öffnen** — im **Chrome**
2. Menü (drei Punkte oben rechts) → **„App installieren"** bzw. **„Zum Startbildschirm hinzufügen"**

---

## So funktioniert's

1. **Kunde anlegen** — oben eintippen, „+ Anlegen"
2. **Kunde antippen** — führt zur Detailansicht
3. **Großer blauer +Button** unten rechts → neuer Eintrag
4. **Zeit-von** ist vorausgefüllt (aktuelle Uhrzeit, auf Viertelstunde gerundet), Zeit-bis + Notiz selbst eintragen
5. **Kopieren** mit dem Klemmbrett-Symbol:
   - Pro Eintrag (kleines Symbol rechts vom Eintrag)
   - Pro Tag („📋 Tag kopieren" rechts oben über der Liste)
   - Alles vom Kunden („Alles kopieren" ganz oben)
6. In den **Arbeitsschein** einfügen

**Format beim Kopieren:** `24.04.2026  08:00–10:30   Anlage geprüft, Sensor getauscht`

---

## ⚠️ WICHTIG: Backup anlegen!

Die Daten liegen nur lokal auf deinem Handy. iOS und Android können Browser-Daten im Extremfall löschen (z.B. bei zu wenig Speicher oder langer Inaktivität der App).

**Empfehlung: einmal pro Woche Backup machen.**

- **Zahnrad-Symbol** oben rechts → **„Backup exportieren"**
- Es entsteht eine Datei `regie-backup-2026-04-24.json`
- Per AirDrop / E-Mail / iCloud / Google Drive sichern

Zum Wiederherstellen: Zahnrad → **„Backup importieren"** → JSON-Datei auswählen.

---

## Typischer Ablauf auf der Baustelle

1. Beim Ankommen: Eintrag anlegen, Zeit-von = jetzt
2. Während der Arbeit: Notiz ergänzen was gemacht wurde
3. Beim Weggehen: Zeit-bis setzen → Speichern
4. Später (Büro, Unterwegs): „Tag kopieren" → in Arbeitsschein einfügen

Einträge bleiben **auch nach Monaten** erhalten (wichtig bei Baustellen-Abschluss) — solange du regelmäßig Backups machst.

---

## Probleme?

- **App zeigt altes Icon / alte Version:** Safari → Einstellungen → Safari → **Verlauf und Websitedaten löschen**, dann neu vom Link installieren
- **Kopieren funktioniert nicht:** Seite muss über HTTPS laufen (ist bei der offiziellen URL der Fall, nicht bei lokalem HTTP)
- **Daten weg:** Falls Backup vorhanden → Zahnrad → Backup importieren

---

*Technisch: Vanilla HTML/CSS/JS, IndexedDB, Service Worker. Kein Tracking, keine Cloud, keine Accounts — alles läuft lokal am Gerät.*
