"""Amiral Battı — network modu uçtan uca (E2E) arayüz testi.

İki gerçek pencere (sunucu + istemci) açar, 5057 portunu kullanır (diğer sunuculara dokunmaz),
hazır akışı, sıra koruması, hamle yayılımı, radar/torpido, oyun sonu ve bağlantı kopması
senaryolarını gerçek buton tıklamalarıyla doğrular.
Çalıştırma: python tests/e2e_network.py
Çıktı: %TEMP%/e2e_network.json
"""
import json
import os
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

import network_game

RESULTS = []
BOX = []
LOOP_ERRORS = []


def record(case, expected, actual, ok, note=""):
    RESULTS.append({"case": case, "expected": expected, "actual": actual, "ok": bool(ok), "note": note})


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
    if label is None:
        return {}
    frame = label.master
    grids = [c for c in frame.winfo_children() if c.winfo_class() == "Frame"]
    if not grids:
        return {}
    mapping = {}
    for button in grids[-1].winfo_children():
        if button.winfo_class() != "Button":
            continue
        info = button.grid_info()
        mapping[(int(info["row"]) - 1, int(info["column"]) - 1)] = button
    return mapping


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


def wait_for(root, predicate, timeout=8.0):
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


def ability(win, prefix):
    for item in all_widgets(win):
        try:
            if item.winfo_class() == "Button" and str(item.cget("text")).startswith(prefix):
                return item
        except tk.TclError:
            continue
    return None


def my_turn(win):
    radar = ability(win, "Radar")
    return radar is not None and str(radar.cget("state")) != "disabled"


def spawn_network(root):
    """open_network_game Toplevel'i döndürmez; yeni pencereyi yakala."""
    known = {str(w) for w in root.winfo_children()}
    network_game.open_network_game(root)
    for w in root.winfo_children():
        if str(w) not in known and isinstance(w, tk.Toplevel):
            return w
    return None


def box_title_has(needle):
    return any(needle in (t or "") for t, _ in BOX)


def status_has(win, needle):
    return any(needle in (t or "") for t in labels(win))


def box_has(needle):
    return any(needle in m for _, m in BOX)


def main():
    tk.Misc.after = fast_after
    root = tk.Tk()

    # --- IP doğrulama ---
    probe = spawn_network(root)
    pump(root, 0.3)
    entry = [w for w in all_widgets(probe) if w.winfo_class() == "Entry"][0]
    entry.delete(0, "end")
    find_button(probe, "Oyuna Katıl").invoke()
    pump(root, 0.3)
    record("TC-04 IP doğrulama", "Boş IP ile bağlanınca 'Sunucu IP adresini gir.' uyarısı",
           f"box={BOX[-1:]}", box_has("Sunucu IP adresini gir"))
    probe.destroy()
    pump(root, 0.2)

    # --- sunucu/istemci çifti ---
    network_game.PORT = 5057
    BOX.clear()
    host = spawn_network(root)
    client = spawn_network(root)
    pump(root, 0.3)

    find_button(host, "Oyun Odası Kur").invoke()
    wait_for(root, lambda: status_has(host, "Oyuncu bekleniyor"), 5)
    record("TC-04 oda kurma", "Sunucu 'Oyuncu bekleniyor...' durumunda",
           f"{[t for t in labels(host) if 'bekleniyor' in t]}", status_has(host, "Oyuncu bekleniyor"))

    find_button(client, "Oyuna Katıl").invoke()
    ready_ok = wait_for(root, lambda: find_button(host, "Hazır") is not None and find_button(client, "Hazır") is not None, 8)
    host_own = grid_map(host, "SENİN TAHTAN")
    client_own = grid_map(client, "SENİN TAHTAN")
    record("TC-04 bağlantı", "İki tarafta 10x10 tahtalar ve Hazır düğmesi oluşur",
           f"ready={ready_ok}, host={len(host_own)}/{len(grid_map(host, 'RAKİBİN TAHTASI'))}, client={len(client_own)}/{len(grid_map(client, 'RAKİBİN TAHTASI'))}",
           ready_ok and len(host_own) == 100 and len(grid_map(host, "RAKİBİN TAHTASI")) == 100
           and len(client_own) == 100 and len(grid_map(client, "RAKİBİN TAHTASI")) == 100)

    find_button(host, "Hazır").invoke()
    pump(root, 0.2)
    record("TC-04 ilk hazır", "Bir taraf hazır olunca diğerini bekler",
           f"{[t for t in labels(host) if 'bekleniyor' in t]}", status_has(host, "Rakibin hazır olması bekleniyor"))
    find_button(client, "Hazır").invoke()
    started = wait_for(root, lambda: "Oyun başladı" in log_text(host) and "Oyun başladı" in log_text(client), 8)
    host_turn_ok = wait_for(root, lambda: my_turn(host), 5)
    record("TC-04 oyun başlangıcı", "İki hazır sonrası oyun başlar, ilk sıra sunucuda",
           f"started={started}, host_turn={host_turn_ok}, client_turn={my_turn(client)}, host_status={[t for t in labels(host) if 'Sıra' in t][:1]}",
           started and host_turn_ok and not my_turn(client))

    # sırası olmayan saldırı
    client_log_before = log_text(client)
    grid_map(client, "RAKİBİN TAHTASI")[(0, 0)].invoke()
    pump(root, 0.3)
    record("TC-04 sıra koruması", "Sırası olmayan oyuncunun atışı işlenmez",
           f"log_aynı={log_text(client) == client_log_before}, status={status_has(client, 'bekleniyor')}",
           log_text(client) == client_log_before and status_has(client, "bekleniyor"))

    # sunucu atışı
    grid_map(host, "RAKİBİN TAHTASI")[(0, 0)].invoke()
    wait_for(root, lambda: client_own[(0, 0)].cget("text") in ("X", "O") and my_turn(client), 5)
    record("TC-04 hamle yayılımı", "Sunucu atışı istemcide işaretlenir, sıra istemciye geçer",
           f"client_cell={client_own[(0, 0)].cget('text')!r}, client_turn={my_turn(client)}, client_log={'Rakip' in log_text(client)}",
           client_own[(0, 0)].cget("text") in ("X", "O") and my_turn(client))

    # istemci atışı
    grid_map(client, "RAKİBİN TAHTASI")[(5, 5)].invoke()
    wait_for(root, lambda: host_own[(5, 5)].cget("text") in ("X", "O") and my_turn(host), 5)
    record("TC-04 karşı hamle", "İstemci atışı sunucuda işaretlenir, sıra sunucuya döner",
           f"host_cell={host_own[(5, 5)].cget('text')!r}, host_turn={my_turn(host)}",
           host_own[(5, 5)].cget("text") in ("X", "O") and my_turn(host))

    # radar
    BOX.clear()
    ability(host, "Radar").invoke()
    grid_map(host, "RAKİBİN TAHTASI")[(4, 4)].invoke()
    wait_for(root, lambda: "Radar" in log_text(host), 5)
    record("TC-04 radar", "4x4 radar sonucu, hak 2, sıra sunucuda kalır",
           f"button={ability(host, 'Radar').cget('text')}, log={[l for l in log_text(host).splitlines() if 'Radar' in l][-1:]}, host_turn={my_turn(host)}, client_turn={my_turn(client)}",
           "Radar" in log_text(host) and ability(host, "Radar").cget("text") == "Radar (2)" and my_turn(host) and not my_turn(client))

    # torpido
    ability(host, "Torpido").invoke()
    grid_map(host, "RAKİBİN TAHTASI")[(4, 4)].invoke()
    wait_for(root, lambda: my_turn(client), 5)
    marks = sum(1 for b in client_own.values() if b.cget("text") in ("X", "O"))
    record("TC-04 torpido", "3x3 torpido 9 kare, sıra istemciye geçer",
           f"client_marks={marks}, host_turn={my_turn(host)}, client_turn={my_turn(client)}, host_log={[l for l in log_text(host).splitlines() if 'Torpido' in l][-1:]}, client_log={[l for l in log_text(client).splitlines() if 'orpido' in l][-1:]}",
           my_turn(client) and marks >= 9
           and any("Torpido" in l for l in log_text(host).splitlines())
           and any("orpido" in l for l in log_text(client).splitlines()))

    # otomatik oynatma
    shot_host = {(0, 0)} | {(r, c) for r in range(4, 7) for c in range(4, 7)}
    shot_client = {(5, 5)}
    cursor = [(r, c) for r in range(10) for c in range(10)]

    def game_over():
        return (box_title_has("Oyun Bitti") or "Oyun bitti" in log_text(host)
                or "Oyun bitti" in log_text(client))

    rounds = 0
    while rounds < 400 and not game_over():
        rounds += 1
        if my_turn(host):
            rest = [p for p in cursor if p not in shot_host]
            if not rest:
                break
            shot_host.add(rest[0])
            grid_map(host, "RAKİBİN TAHTASI")[rest[0]].invoke()
        elif my_turn(client):
            rest = [p for p in cursor if p not in shot_client]
            if not rest:
                break
            shot_client.add(rest[0])
            grid_map(client, "RAKİBİN TAHTASI")[rest[0]].invoke()
        pump(root, 0.05)
    over_ok = game_over()
    winner_host = "Oyun bitti: Kazandın!" in log_text(host)
    winner_client = "Oyun bitti: Kazandın!" in log_text(client)
    record("TC-04 oyun sonu", "Oyun biter; kazanan ve kaybeden ekranları doğru mesajı gösterir",
           f"over={over_ok}, rounds={rounds}, host_win={winner_host}, client_win={winner_client}, box={BOX[-1:]}, status={[t for t in labels(host) if 'KAZANDIN' in t or 'kazandı' in t][:1]}",
           over_ok and (winner_host != winner_client) and sum(1 for m in ("Tebrikler", "Rakibin") if box_has(m)) >= 1)
    before = len(BOX)
    enemy = [b for b in grid_map(host, "RAKİBİN TAHTASI").values() if str(b.cget("state")) != "disabled"]
    if enemy:
        enemy[-1].invoke()
    pump(root, 0.2)
    record("TC-04 bitiş sonrası", "Oyun bittikten sonra atış işlenmez",
           f"box_arttı={len(BOX) > before}, açık_hücre={len(enemy)}",
           len(BOX) == before and not enemy)

    # bağlantı kopması: biten oyunda mesaj bastırılır, oyun ortasında yeni çift gerekir
    for win in (host, client):
        try:
            win.tk.call(win.protocol("WM_DELETE_WINDOW"))
        except Exception:
            pass
    pump(root, 0.6)
    # yok edilen pencerelerin bekleyen after zincirleri eski "Oyun Bitti" kutusunu yeniden basmasın
    for aid in root.tk.splitlist(root.tk.call("after", "info")):
        try:
            root.tk.call("after", "cancel", aid)
        except Exception:
            pass
    BOX.clear()
    host2 = spawn_network(root)
    client2 = spawn_network(root)
    pump(root, 0.3)
    find_button(host2, "Oyun Odası Kur").invoke()
    wait_for(root, lambda: status_has(host2, "Oyuncu bekleniyor"), 5)
    find_button(client2, "Oyuna Katıl").invoke()
    ready_ok = wait_for(root, lambda: find_button(host2, "Hazır") is not None and find_button(client2, "Hazır") is not None, 10)
    if ready_ok:
        find_button(host2, "Hazır").invoke()
        find_button(client2, "Hazır").invoke()
        wait_for(root, lambda: my_turn(host2), 8)
    record("TC-04 yeni çift kurulumu", "Önceki çift kapatıldıktan sonra port yeniden kullanılabilir, hazır butonları gelir",
           f"ready_ok={ready_ok}, host2_exists={bool(host2.winfo_exists())}, button={find_button(host2, 'Hazır') is not None}", ready_ok)
    handler = client2.protocol("WM_DELETE_WINDOW")
    client2.tk.call(handler)
    lost = wait_for(root, lambda: box_has("bağlantısı kesildi"), 8)
    record("TC-04 bağlantı kopması", "İstemci kapanınca sunucu 'Diğer oyuncunun bağlantısı kesildi.' uyarısı alır",
           f"box={BOX[-2:]}", lost)
    host2.destroy()
    pump(root, 0.2)

    # tek taraflı hazır ve sunucu kapanması senaryoları
    BOX.clear()
    host3 = spawn_network(root)
    client3 = spawn_network(root)
    pump(root, 0.3)
    find_button(host3, "Oyun Odası Kur").invoke()
    wait_for(root, lambda: status_has(host3, "Oyuncu bekleniyor"), 5)
    find_button(client3, "Oyuna Katıl").invoke()
    ready3 = wait_for(root, lambda: find_button(host3, "Hazır") is not None and find_button(client3, "Hazır") is not None, 10)
    if ready3:
        find_button(host3, "Hazır").invoke()
        pump(root, 0.8)
    record("TC-04 tek taraflı hazır", "Hazır olan sunucuda 'Rakibin hazır olması bekleniyor', istemcide 'Rakip hazır!' yazısı çıkar, oyun başlamaz",
           f"ready_ok={ready3}, host={status_has(host3, 'Rakibin hazır olması bekleniyor')}, client={status_has(client3, 'Rakip hazır')}, basladi={my_turn(host3) or my_turn(client3)}",
           ready3 and status_has(host3, "Rakibin hazır olması bekleniyor")
           and status_has(client3, "Rakip hazır") and not my_turn(host3) and not my_turn(client3))
    if ready3:
        find_button(client3, "Hazır").invoke()
        wait_for(root, lambda: my_turn(host3), 6)
    BOX.clear()
    host3.tk.call(host3.protocol("WM_DELETE_WINDOW"))
    srv_lost = wait_for(root, lambda: box_has("Sunucu bağlantısı kesildi"), 8)
    record("TC-04 sunucu kapanması", "Oyun sırasında sunucu kapanınca istemci 'Sunucu bağlantısı kesildi.' uyarısı alır",
           f"box={BOX[-2:]}", srv_lost)
    client3.destroy()
    pump(root, 0.2)

    ok = sum(1 for r in RESULTS if r["ok"])
    payload = json.dumps({"total": len(RESULTS), "passed": ok, "results": RESULTS}, ensure_ascii=False, indent=1)
    Path(tempfile.gettempdir(), "e2e_network.json").write_text(payload, encoding="utf-8")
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
