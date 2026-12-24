"""Amiral Battı — bilgisayara karşı mod uçtan uca (E2E) arayüz testi.

Gerçek Tkinter arayüzünü sürer: mainloop devre dışı bırakılır, runpy ile main.py
çalıştırılır, butonlar gerçek invoke() ile tıklanır, messagebox çağrıları kaydedilir.
Çalıştırma: python tests/e2e_bilgisayara_karsi.py (odevler/amiral-batti kökünden veya herhangi bir yerden).
Çıktı: %TEMP%/e2e_bilgisayara_karsi.json
"""
import json
import os
import random
import runpy
import sys
import tempfile
import time
import traceback
from pathlib import Path

BASE = Path(__file__).resolve().parents[1]
os.chdir(BASE)
sys.path.insert(0, str(BASE))

import tkinter as tk
from tkinter import messagebox

RESULTS = []
BOX = []
LOOP_ERRORS = []


def record(case, expected, actual, ok, note=""):
    RESULTS.append({"case": case, "expected": expected, "actual": actual, "ok": bool(ok), "note": note})


def patch_messagebox():
    for name in ("showinfo", "showerror", "showwarning"):
        setattr(messagebox, name, lambda title=None, message=None, **kw: BOX.append((str(title), str(message))))


ORIGINAL_AFTER = tk.Misc.after


def fast_after(self, ms, func=None, *args):
    if func is None:
        return ORIGINAL_AFTER(self, ms)
    return ORIGINAL_AFTER(self, 10 if ms >= 40 else ms, func, *args)


def all_widgets(widget):
    out = []
    for child in widget.winfo_children():
        out.append(child)
        out.extend(all_widgets(child))
    return out


def find_button(widget, text):
    for item in all_widgets(widget):
        try:
            if item.winfo_class() == "Button" and item.cget("text") == text:
                return item
        except tk.TclError:
            continue
    return None


def labels(widget):
    out = []
    for item in all_widgets(widget):
        try:
            if item.winfo_class() == "Label":
                out.append(item.cget("text"))
        except tk.TclError:
            continue
    return out


def find_label(widget, text):
    for item in all_widgets(widget):
        try:
            if item.winfo_class() == "Label" and item.cget("text") == text:
                return item
        except tk.TclError:
            continue
    return None


def grid_map(widget, heading):
    label = find_label(widget, heading)
    assert label is not None, heading
    frame = label.master
    grids = [c for c in frame.winfo_children() if c.winfo_class() == "Frame"]
    grid = grids[-1]
    mapping = {}
    for button in grid.winfo_children():
        if button.winfo_class() != "Button":
            continue
        info = button.grid_info()
        mapping[(int(info["row"]) - 1, int(info["column"]) - 1)] = button
    return mapping


def own_cell(win, r, c):
    return grid_map(win, "SENİN TAHTAN")[(r, c)]


def enemy_cell(win, r, c):
    return grid_map(win, "BİLGİSAYARIN TAHTASI")[(r, c)]


def log_text(win):
    for item in all_widgets(win):
        if item.winfo_class() == "Text":
            return item.get("1.0", "end")
    return ""


def pump(root, seconds=0.4):
    deadline = time.time() + seconds
    while time.time() < deadline:
        try:
            root.update()
        except tk.TclError as exc:
            LOOP_ERRORS.append(str(exc))
            break
        time.sleep(0.005)


def wait_for(root, predicate, timeout=6.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            root.update()
        except tk.TclError as exc:
            LOOP_ERRORS.append(str(exc))
            return False
        if predicate():
            return True
        time.sleep(0.01)
    return False


def ability(win, name):
    for item in all_widgets(win):
        try:
            if item.winfo_class() == "Button" and str(item.cget("text")).startswith(name):
                return item
        except tk.TclError:
            continue
    return None


def player_turn(win):
    radar = ability(win, "RADAR")
    return radar is not None and str(radar.cget("state")) != "disabled"


def status_has(win, needle):
    return any(needle in (t or "") for t in labels(win))


def open_computer(root):
    find_button(root, "Bilgisayara Karşı Oyna").invoke()
    pump(root, 0.4)
    return [w for w in root.winfo_children() if isinstance(w, tk.Toplevel)][-1]


def start_game(win, root):
    find_button(win, "Oyunu Başlat").invoke()
    pump(root, 0.4)


def main():
    patch_messagebox()
    tk.Misc.after = fast_after
    original_mainloop = tk.Tk.mainloop
    tk.Tk.mainloop = lambda self: None
    runpy.run_path(str(BASE / "main.py"), run_name="__main__")
    root = tk._default_root
    tk.Tk.mainloop = original_mainloop

    # ---------------- TC-01 ----------------
    menu = find_button(root, "Bilgisayara Karşı Oyna") and find_button(root, "Çıkış") and find_button(root, "Network ile Oyna")
    record("TC-01 ana pencere", "Başlık 'Amiral Battı'; menü: Bilgisayara Karşı Oyna, Network ile Oyna, Çıkış",
           f"title={root.title()!r}, menu={bool(menu)}, geometry={root.winfo_width()}x{root.winfo_height()}",
           root.title() == "Amiral Battı" and bool(menu))
    doc_menu = find_button(root, "Ağ Üzerinden Oyna") is not None
    record("TC-01 menü metni (belge karşılaştırması)", "Belgede 'Ağ Üzerinden Oyna' menü öğesi",
           f"gerçek metin='Network ile Oyna', 'Ağ Üzerinden Oyna' var mı={doc_menu}", not doc_menu,
           "Belge metni ile uygulama metni farklı")

    win = open_computer(root)
    own = grid_map(win, "SENİN TAHTAN")
    enemy = grid_map(win, "BİLGİSAYARIN TAHTASI")
    start_btn = find_button(win, "Oyunu Başlat")
    record("TC-01 ekran", "10x10 iki tahta; başlıklar; RADAR(3), TORPİDO(2); başlat etkin; 'Otomatik yerleşim' bilgisi",
           f"own={len(own)}, enemy={len(enemy)}, start={start_btn['state']}, radar={ability(win, 'RADAR').cget('text')}, torpido={ability(win, 'TORPİDO').cget('text')}, info={[t for t in labels(win) if 'yerleşim' in t.lower()][:1]}",
           len(own) == 100 and len(enemy) == 100 and str(start_btn["state"]) == "normal"
           and ability(win, "RADAR").cget("text") == "RADAR (3)" and ability(win, "TORPİDO").cget("text") == "TORPİDO (2)"
           and any("Otomatik yerleşim" in t for t in labels(win)))
    record("TC-01 koordinat etiketleri", "A-J ve 1-10 etiketleri",
           f"A={find_label(win, 'A') is not None}, J={find_label(win, 'J') is not None}, 1={find_label(win, '1') is not None}, 10={find_label(win, '10') is not None}",
           all(find_label(win, t) is not None for t in ("A", "J", "1", "10")))
    win.destroy()
    pump(root, 0.2)

    # ---------------- TC-02 manuel yerleştirme ----------------
    win = open_computer(root)
    find_button(win, "Manuel Yerleşim").invoke()
    pump(root, 0.2)
    record("TC-02 manuel başlangıç", "'Sıradaki gemi: 4 kareli' bilgisi",
           f"{[t for t in labels(win) if 'Sıradaki gemi' in t]}",
           any("Sıradaki gemi: 4 kareli" in t for t in labels(win)))
    find_button(win, "Yön: Yatay").invoke()
    pump(root, 0.1)
    dikey = find_button(win, "Yön: Dikey") is not None
    find_button(win, "Yön: Dikey").invoke()
    pump(root, 0.1)
    record("TC-02 yön geçişi", "Yön: Yatay → Yön: Dikey → Yön: Yatay",
           f"dikey={dikey}, yatay_geri={find_button(win, 'Yön: Yatay') is not None}",
           dikey and find_button(win, "Yön: Yatay") is not None)

    gcount = lambda: sum(1 for b in grid_map(win, "SENİN TAHTAN").values() if b.cget("text") == "G")

    own_cell(win, 0, 9).invoke()
    pump(root, 0.1)
    record("TC-02 sınır dışı", "'Gemi tahtaya sığmıyor...' uyarısı, gemi yerleşmez",
           f"msg={status_has(win, 'sığmıyor')}, G={gcount()}", status_has(win, "sığmıyor") and gcount() == 0)

    own_cell(win, 0, 0).invoke()
    pump(root, 0.1)
    record("TC-02 geçerli 4 kare", "(0,0)-(0,3) yerleşir, G=4",
           f"G={gcount()}, info={[t for t in labels(win) if 'Sıradaki gemi' in t]}", gcount() == 4)

    own_cell(win, 2, 1).invoke()
    pump(root, 0.1)
    own_cell(win, 2, 0).invoke()
    pump(root, 0.1)
    record("TC-02 çakışma", "Yeni 3 kare (2,0) eski gemiyle çakışır: 'Burada başka bir gemi var...' uyarısı, G=7",
           f"msg={status_has(win, 'başka bir gemi var')}, G={gcount()}, next={[t for t in labels(win) if 'Sıradaki' in t]}",
           status_has(win, "başka bir gemi var") and gcount() == 7)

    # dikey 3 kare (5,5)
    find_button(win, "Yön: Yatay").invoke()
    pump(root, 0.1)
    own_cell(win, 5, 5).invoke()
    pump(root, 0.1)
    record("TC-02 dikey yerleştirme", "Yön dikeyken (5,5)-(7,5), G=10",
           f"G={gcount()}, cells={(own_cell(win,5,5).cget('text'), own_cell(win,6,5).cget('text'), own_cell(win,7,5).cget('text'))}",
           gcount() == 10 and all(own_cell(win, r, 5).cget("text") == "G" for r in (5, 6, 7)))

    own_cell(win, 5, 5).invoke()
    pump(root, 0.1)
    record("TC-02 gemi kaldırma", "Yerleşmiş gemiye tıklanınca kaldırılır, G=7",
           f"G={gcount()}, info={[t for t in labels(win) if 'Sıradaki' in t]}", gcount() == 7)

    own_cell(win, 5, 5).invoke()
    pump(root, 0.1)
    find_button(win, "Yön: Dikey").invoke()
    pump(root, 0.1)
    own_cell(win, 8, 0).invoke()
    pump(root, 0.1)
    own_cell(win, 8, 3).invoke()
    pump(root, 0.1)
    record("TC-02 tüm filo", "14 kare G, 'Tüm gemiler yerleşti.', başlat etkin",
           f"G={gcount()}, info={[t for t in labels(win) if 'Tüm gemiler' in t or 'Sıradaki' in t]}, start={find_button(win, 'Oyunu Başlat')['state']}",
           gcount() == 14 and any("Tüm gemiler" in t for t in labels(win)) and str(find_button(win, "Oyunu Başlat")["state"]) == "normal")

    find_button(win, "Oyunu Başlat").invoke()
    pump(root, 0.4)
    record("TC-02 başlatma", "'Oyun başladı', panel kilitli, yetenekler etkin",
           f"log={'Oyun başladı' in log_text(win)}, manual={find_button(win, 'Manuel Yerleşim')['state']}, radar={ability(win, 'RADAR')['state']}",
           "Oyun başladı" in log_text(win) and find_button(win, "Manuel Yerleşim") is not None and str(find_button(win, "Manuel Yerleşim")["state"]) == "disabled" and str(ability(win, "RADAR")["state"]) == "normal")

    # otomatik yerleşim
    win.destroy()
    pump(root, 0.2)
    win = open_computer(root)
    find_button(win, "Manuel Yerleşim").invoke()
    pump(root, 0.2)
    own_cell(win, 0, 0).invoke()
    pump(root, 0.2)
    incomplete = str(find_button(win, "Oyunu Başlat")["state"])
    find_button(win, "Otomatik Yerleşim").invoke()
    pump(root, 0.2)
    gcount2 = sum(1 for b in grid_map(win, "SENİN TAHTAN").values() if b.cget("text") == "G")
    record("TC-02 eksik filo + otomatik", "Tek gemide başlat pasif; otomatik yerleşim 14 kare ve başlat etkin",
           f"incomplete={incomplete}, G={gcount2}, start={find_button(win, 'Oyunu Başlat')['state']}",
           incomplete == "disabled" and gcount2 == 14 and str(find_button(win, "Oyunu Başlat")["state"]) == "normal")
    win.destroy()
    pump(root, 0.2)

    # ---------------- TC-03 ----------------
    win = open_computer(root)
    start_game(win, root)
    enemy_cell(win, 0, 0).invoke()
    first_text = enemy_cell(win, 0, 0).cget("text")
    first_log = log_text(win)
    record("TC-03 ilk atış", "'1A' günlükte, hücre X/O, durum mesajı",
           f"cell={first_text!r}, log={'1A' in first_log}, status={[t for t in labels(win) if any(k in t for k in ('İSABET', 'ISKA', 'BATTI'))][:1]}",
           first_text in ("X", "O") and "1A" in first_log)
    enemy_cell(win, 0, 1).invoke()
    record("TC-03 hızlı ikinci tık", "Sıra bilgisayardayken ikinci atış işlenmez",
           f"1B_cell={enemy_cell(win, 0, 1).cget('text')!r}, player_turn={player_turn(win)}",
           enemy_cell(win, 0, 1).cget("text") == " " and not player_turn(win))
    wait_for(root, lambda: player_turn(win), 5)
    record("TC-03 bilgisayar hamlesi", "Bilgisayar saldırır, sıra oyuncuya döner",
           f"player_turn={player_turn(win)}, log={'Bilgisayar' in log_text(win)}",
           player_turn(win) and "Bilgisayar" in log_text(win))
    enemy_cell(win, 0, 0).invoke()
    pump(root, 0.1)
    record("TC-03 aynı kare", "'Bu kareye daha önce saldırdın!' uyarısı, sıra değişmez",
           f"msg={status_has(win, 'daha önce saldırdın')}, player_turn={player_turn(win)}",
           status_has(win, "daha önce saldırdın") and player_turn(win))
    win.destroy()
    pump(root, 0.2)

    # radar
    win = open_computer(root)
    start_game(win, root)
    BOX.clear()
    ability(win, "RADAR").invoke()
    pump(root, 0.1)
    record("TC-03 radar modu", "Radar modu istemi görünür",
           f"{[t for t in labels(win) if 'Radar' in t][:2]}", any("Radar" in t for t in labels(win)))
    enemy_cell(win, 4, 4).invoke()
    pump(root, 0.3)
    record("TC-03 radar sonucu", "'4x4 alanda N gemi karesi' mesajı, RADAR (2), sıra oyuncuda",
           f"box={BOX[-1:]}, radar={ability(win, 'RADAR').cget('text')}, player_turn={player_turn(win)}, log={'Radar' in log_text(win)}",
           bool(BOX) and "4x4" in BOX[-1][1] and ability(win, "RADAR").cget("text") == "RADAR (2)" and player_turn(win))
    BOX.clear()
    ability(win, "RADAR").invoke()
    enemy_cell(win, 9, 9).invoke()
    pump(root, 0.3)
    record("TC-03 radar köşe", "Köşede alan tahtaya kırpılır, RADAR (1)",
           f"box={BOX[-1:]}, radar={ability(win, 'RADAR').cget('text')}",
           bool(BOX) and ability(win, "RADAR").cget("text") == "RADAR (1)")
    ability(win, "RADAR").invoke()
    enemy_cell(win, 0, 8).invoke()
    pump(root, 0.3)
    record("TC-03 radar tükenmesi", "Üçüncü sonrası RADAR (0) pasif",
           f"text={ability(win, 'RADAR').cget('text')}, state={ability(win, 'RADAR')['state']}",
           ability(win, "RADAR").cget("text") == "RADAR (0)" and str(ability(win, "RADAR")["state"]) == "disabled")
    win.destroy()
    pump(root, 0.2)

    # torpido
    win = open_computer(root)
    start_game(win, root)
    BOX.clear()
    ability(win, "TORPİDO").invoke()
    enemy_cell(win, 4, 4).invoke()
    marks = sum(1 for b in grid_map(win, "BİLGİSAYARIN TAHTASI").values() if b.cget("text") in ("X", "O"))
    status_msg = [t for t in labels(win) if "Torpido" in t]
    record("TC-03 torpido", "3x3 9 kare, 'Torpido: 9 kareye atıldı, N isabet!', TORPİDO (1), sıra geçer",
           f"status={status_msg[:1]}, marks={marks}, button={ability(win, 'TORPİDO').cget('text')}, player_turn={player_turn(win)}",
           marks == 9 and any("9 kareye atıldı" in t for t in status_msg) and ability(win, "TORPİDO").cget("text") == "TORPİDO (1)" and not player_turn(win))
    wait_for(root, lambda: player_turn(win), 5)
    ability(win, "TORPİDO").invoke()
    enemy_cell(win, 4, 4).invoke()
    pump(root, 0.2)
    record("TC-03 torpido tekrar alan", "'Tüm kareler zaten vurulmuş' uyarısı, hak değişmez",
           f"status={[t for t in labels(win) if 'vurulmuş' in t]}, button={ability(win, 'TORPİDO').cget('text')}",
           status_has(win, "vurulmuş") and ability(win, "TORPİDO").cget("text") == "TORPİDO (1)")
    win.destroy()
    pump(root, 0.2)

    # torpido köşe: 9.9 merkez, (8,8) önceden vurulmuş -> 8 kare
    win = open_computer(root)
    start_game(win, root)
    enemy_cell(win, 8, 8).invoke()
    wait_for(root, lambda: player_turn(win), 5)
    ability(win, "TORPİDO").invoke()
    enemy_cell(win, 9, 9).invoke()
    status_msg = [t for t in labels(win) if "Torpido" in t]
    record("TC-03 torpido kenar", "Köşede 3x3 içeri kayar, önceden vurulan kare hariç 8 kare",
           f"status={status_msg[:1]}, marks={sum(1 for b in grid_map(win, 'BİLGİSAYARIN TAHTASI').values() if b.cget('text') in ('X', 'O'))}",
           any("8 kareye atıldı" in t for t in status_msg))
    win.destroy()
    pump(root, 0.2)

    # ---------------- TC-05 oyuncu kazanır ----------------
    win = open_computer(root)
    start_game(win, root)
    random.choice = lambda seq: (9, 0)
    BOX.clear()
    shots = 0
    for r in range(10):
        for c in range(10):
            if BOX and any("Tebrikler" in m for _, m in BOX):
                break
            if not player_turn(win):
                wait_for(root, lambda: player_turn(win), 3)
            if BOX and any("Tebrikler" in m for _, m in BOX):
                break
            enemy_cell(win, r, c).invoke()
            shots += 1
            pump(root, 0.02)
    win_ok = any("Tebrikler" in m for _, m in BOX)
    record("TC-05 oyuncu kazanır", "Tüm gemiler batınca 'Tebrikler...' ve 'Oyun bitti'",
           f"shots={shots}, box={BOX[-1:]}, tail={log_text(win).splitlines()[-2:]}",
           win_ok and "Oyun bitti" in log_text(win))
    before = len(BOX)
    enemy_cell(win, 0, 0).invoke()
    pump(root, 0.1)
    record("TC-05 bitiş sonrası", "Oyun bittikten sonra atış işlenmez, yetenekler pasif",
           f"box_arttı={len(BOX) > before}, radar={ability(win, 'RADAR')['state']}",
           len(BOX) == before and str(ability(win, "RADAR")["state"]) == "disabled")
    win.destroy()
    pump(root, 0.2)

    # ---------------- TC-05 bilgisayar kazanır ----------------
    win = open_computer(root)
    start_game(win, root)
    ships = [pos for pos, b in grid_map(win, "SENİN TAHTAN").items() if b.cget("text") == "G"]
    cursor = iter(ships * 20)
    random.choice = lambda seq: next(cursor)
    BOX.clear()
    rounds = 0
    for r in range(10):
        for c in range(10):
            if BOX and any("Bilgisayar" in m for _, m in BOX):
                break
            if not player_turn(win):
                wait_for(root, lambda: player_turn(win), 3)
            if BOX and any("Bilgisayar" in m for _, m in BOX):
                break
            enemy_cell(win, r, c).invoke()
            rounds += 1
            pump(root, 0.02)
    lose_ok = any("Bilgisayar" in m for _, m in BOX)
    record("TC-05 bilgisayar kazanır", "Bilgisayar tüm gemileri batırınca kayıp mesajı",
           f"ship_cells={len(ships)}, rounds={rounds}, box={BOX[-1:]}, tail={log_text(win).splitlines()[-2:]}",
           lose_ok and "Bilgisayar bütün gemilerini batırdı" in log_text(win))
    win.destroy()
    pump(root, 0.2)

    ok = sum(1 for r in RESULTS if r["ok"])
    payload = json.dumps({"total": len(RESULTS), "passed": ok, "results": RESULTS}, ensure_ascii=False, indent=1)
    Path(tempfile.gettempdir(), "e2e_bilgisayara_karsi.json").write_text(payload, encoding="utf-8")
    print(payload)
    print("LOOP_ERRORS", len(LOOP_ERRORS))
    root.destroy()


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        for r in RESULTS:
            print("PASS" if r["ok"] else "FAIL", r["case"], "|", r["actual"])
