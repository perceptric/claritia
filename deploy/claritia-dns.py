#!/usr/bin/env python3
"""Asks Claritia which email records a product's domain needs, adds them at Namecheap, and keeps every record that is there.

Namecheap's API replaces the whole list of records at once. So this reads the list, saves a copy, shows what it will
add, asks, sends old and new together, then reads the list again and checks that nothing is missing.

  python3 claritia-dns.py Whitlock no-reply@askwhitlock.com                    add the records
  python3 claritia-dns.py Whitlock no-reply@askwhitlock.com restore <copy>     put a saved list back

Your API key is typed here, never shown and never saved.
"""
import getpass, json, os, re, subprocess, sys, time, urllib.parse, urllib.request
import xml.etree.ElementTree as ET

if len(sys.argv) not in (3, 5) or not re.fullmatch(r"[^@\s]+@[a-z0-9-]+\.[a-z]+", sys.argv[2]):
    sys.exit(__doc__)
PRODUCT, FROM = sys.argv[1:3]
SLD, TLD = FROM.split("@")[1].split(".")
FIELDS = ("Name", "Type", "Address", "MXPref", "TTL")
TYPES = {"A", "AAAA", "ALIAS", "CAA", "CNAME", "MX", "MXE", "NS", "TXT", "URL", "URL301", "FRAME"}
API = os.environ.get("NAMECHEAP_API", "https://api.namecheap.com/xml.response")
IP = os.environ.get("CLIENT_IP", "149.56.19.140")


def stop(message):
    sys.exit(f"\nStopped: {message}")


def call(login, command, **more):
    data = {**login, "ClientIp": IP, "Command": f"namecheap.domains.dns.{command}", "SLD": SLD, "TLD": TLD, **more}
    try:
        with urllib.request.urlopen(API, urllib.parse.urlencode(data).encode(), timeout=60) as r:
            root = ET.fromstring(r.read())
    except (OSError, ET.ParseError) as e:
        stop(f"Namecheap didn't answer properly ({type(e).__name__}).")
    for e in root.iter():
        e.tag = e.tag.split("}")[-1]
    if root.get("Status") != "OK":
        stop("Namecheap said: " + "; ".join((e.text or "").strip() for e in root.iter("Error")))
    return root


def read(login):
    result = call(login, "getHosts").find(".//DomainDNSGetHostsResult")
    if result is None or result.get("IsUsingOurDNS", "").lower() != "true":
        stop(f"{SLD}.{TLD} doesn't use Namecheap's DNS.")
    return result.get("EmailType", ""), [{f: h.get(f, "") for f in FIELDS} for h in result.iter("host")]


def write(login, email, records):
    body = {"EmailType": email}
    for i, r in enumerate(records, 1):
        body.update({f"HostName{i}": r["Name"], f"RecordType{i}": r["Type"], f"Address{i}": r["Address"], f"MXPref{i}": r["MXPref"], f"TTL{i}": r["TTL"]})
    result = call(login, "setHosts", **body).find(".//DomainDNSSetHostsResult")
    if result is None or result.get("IsSuccess", "").lower() != "true":
        stop("Namecheap didn't save the records.")


def same(r):
    address = r["Address"].strip()
    if r["Type"] not in ("TXT", "CAA"):
        address = address.rstrip(".").lower()
    return (r["Name"].lower(), r["Type"], address, r["MXPref"] if r["Type"] == "MX" else "")


def docker(*a):
    try:
        r = subprocess.run(["docker", *a], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=120)
    except (OSError, subprocess.TimeoutExpired) as e:
        stop(f"docker didn't answer ({type(e).__name__}). Run this on the server.")
    return r.returncode, r.stdout, (r.stderr.strip() or r.stdout.strip()).splitlines()[-1:]


def asked(account, tries=int(os.environ.get("TRIES", "18"))):
    """The records Claritia is still looking for. This also makes the product's workspace there, if it's the first time."""
    _, out, _ = docker("ps", "--format", "{{.ID}} {{.Image}}")
    box = next((i for i, image in (x.split(" ", 1) for x in out.splitlines() if " " in x) if re.search(r"(^|/)claritia-intel([:@]|$)", image)), None)
    if not box:
        stop("Claritia isn't running on this server.")
    code, out, why = docker("exec", box, "node", "worker-intel/product.ts", "connect", PRODUCT, account, FROM)
    if code:
        stop("Claritia said: " + " ".join(why))
    rows = [x.split("\t") for x in out.splitlines()]
    zone = next((x[1] for x in rows if x[0] == "zone" and len(x) > 1), "")
    if zone != f"{SLD}.{TLD}":
        stop(f"Claritia asked for records on '{zone}', not {SLD}.{TLD}. Nothing was changed.")
    records = [x + [""] * (7 - len(x)) for x in rows if x[0] == "record"]
    if not records and tries > 1:
        if tries == 18:
            print("Asking Claritia for the records. This can take a minute.", flush=True)
        time.sleep(5)
        return asked(account, tries - 1)
    if not records:
        stop("Claritia hasn't listed its records yet. Run this again in a minute.")
    wrong = [x for x in records if x[1] == "wrong"]
    if wrong:
        for x in wrong:
            print(f"  {x[2]} {x[3]} should be {x[4]}, and is {x[6]}")
        stop("a record is there with another value. Nothing was changed.")
    dot = lambda t, v: v if t == "TXT" else v.rstrip(".") + "."
    return [{"Name": n, "Type": t, "Address": dot(t, v), "MXPref": p or "10", "TTL": "1799"} for _, state, t, n, v, p, *_ in records if state != "verified"]


def show(records):
    for r in records:
        print(f"  {r['Type']:<6} {r['Name']:<46} {(r['MXPref'] + ' ') if r['Type'] == 'MX' else ''}{r['Address'][:80]}")


def save(login, email, records, copy):
    write(login, email, records)
    time.sleep(float(os.environ.get("WAIT", "3")))
    now_email, now = read(login)
    have = [same(r) for r in now]
    missing = [r for r in records if same(r) not in have]
    if missing or now_email != email:
        print("\nThese aren't there after saving:")
        show(missing)
        stop(f"the list isn't as it should be. To put the old one back:\n  python3 {sys.argv[0]} {PRODUCT} {FROM} restore {copy}")
    return now


def main():
    print(f"{SLD}.{TLD} at Namecheap")
    restoring = sys.argv[3:4] == ["restore"]
    account = "" if restoring else (os.environ.get("ACCOUNT") or input("Email you sign in to Claritia with: ")).strip()
    if not restoring and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", account):
        stop("that isn't an email address.")
    add = [] if restoring else asked(account)
    if not restoring and not add:
        return print("\nClaritia has found all its records already. Nothing to do.")
    user = input("Namecheap username: ").strip()
    key = getpass.getpass("Namecheap API key (nothing shows while you paste): ").strip()
    if not user or not key:
        stop("both are needed.")
    login = {"ApiUser": user, "UserName": user, "ApiKey": key}
    email, old = read(login)
    if not old:
        stop("Namecheap returned no records, which can't be right. Nothing was changed.")
    copy = f"namecheap-{SLD}-{time.strftime('%Y%m%d-%H%M%S')}-{os.getpid()}.json"
    with open(copy, "x") as f:
        json.dump({"email": email, "records": old}, f, indent=1)

    if restoring:
        with open(sys.argv[4]) as f:
            back = json.load(f)
        print(f"\nThis replaces the {len(old)} records there now with these {len(back['records'])}:")
        show(back["records"])
        if input("\nType yes to put them back: ").strip().lower() != "yes":
            stop("nothing was changed.")
        save(login, back["email"], back["records"], copy)
        return print("\nDone. The saved records are back.")

    odd = sorted({r["Type"] for r in old} - TYPES)
    if odd:
        stop(f"there are records of a kind this can't keep safely ({', '.join(odd)}). Nothing was changed.")
    if email != "MX":
        stop(f"Mail Settings is '{email}', not Custom MX. Nothing was changed.")
    have = [same(r) for r in old]
    new = [r for r in add if same(r) not in have]
    print(f"\n{len(old)} records there now, all kept (copy saved in {copy}):")
    show(old)
    if not new:
        return print("\nClaritia's records are all there already. Nothing to do.")
    print(f"\n{len(new)} to add:")
    show(new)
    if input("\nType yes to add them: ").strip().lower() != "yes":
        stop("nothing was changed.")
    now = save(login, email, old + new, copy)
    print(f"\nDone. {len(now)} records, with every old one still there.")


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        stop("nothing more was done.")
