# A second copy of the saved work

The home holds Adrian's only copies of his words, recordings and photographs. `scripts/backup.mjs` takes a second copy and can bring it back. It is a tool Adrian runs, or agrees to have run on a schedule; it is not run by agents against the home without his yes, and nothing here installs a schedule.

## Taking a copy

```sh
HOME_DIR="$HOME/Library/Application Support/i64os/ar-create"
node "$HOME_DIR/service/scripts/backup.mjs" save --home "$HOME_DIR" --to "<a folder on another disk>"
```

- It copies everything under `data` except what can be downloaded again (`recordings/models`, `recordings/cache`) and the marker of the running app, plus `RELEASE.json` and the settings file `config/local.json`. The relocation proof beside it is private to this Mac and is left out; keep the home's own `config` folder when you bring `data` back.
- It is safe while the app is running. The app replaces its files whole, and a file that changes during the copy is copied again.
- A file that has not changed is stored once, however many copies are taken, so a daily copy of a large recordings folder costs little.
- It keeps the newest 30 copies (`--keep` changes that) and removes only bytes that no kept copy needs.
- It never writes inside the home and never follows a link out of it.
- If the folder is on the same disk as the home, it says so: that protects against a mistake or a bad release, not against the disk failing.

## Prepared, not switched on: once a day to an outside disk

Two commands get a schedule ready. Neither copies or switches on anything.

```sh
node backup.mjs measure  --home "$HOME_DIR" --disk "/Volumes/<disk>"
node backup.mjs schedule --home "$HOME_DIR" --to "/Volumes/<disk>/AR Create second copy" --disk "/Volumes/<disk>" --at 13:00
```

- `measure` says how big a first copy would be, from names and sizes alone, and how much room the disk has.
- `schedule` prints the once-a-day job for macOS. Once a day in the early afternoon, because the Mac is usually awake then; if it is asleep, macOS runs the job when it wakes.
- `--disk` names the outside disk. When it is not connected the copy stops and says so, instead of making a folder of the same name on this Mac. The next day's run tries again.
- A copy that would not fit stops before it starts.

To switch it on, after Adrian's yes and once the installed app has these commands: save the printed text as `~/Library/LaunchAgents/com.i64os.ar-create.backup.plist`, load it, run it once, then run `verify`. macOS may ask once whether the job may use the outside disk.

An outside disk formatted as ExFAT has no locks of its own: anyone who holds the disk can read the copy.

## Looking and checking

```sh
node backup.mjs list   --to "<folder>"
node backup.mjs verify --to "<folder>"     # reads every byte of the newest copy and compares
```

## Bringing a copy back

```sh
node backup.mjs restore --to "<folder>" --into "<a new, empty folder>"
```

Restore only fills a new, empty folder and checks every byte. It never writes over the home. To use the restored data: stop the app, move the home's `data` folder aside under a new name, and put the restored `data` folder in its place. Words that were only in an open browser tab are not in any copy.

## Before installing a release

A release can change saved files on its first start, and rolling back restores the code only. Add `--copy-data-to "<folder>"` to the `scripts/release.mjs` command: it takes a copy before the swap, and a copy that cannot be made stops the install with the running app untouched.

## Still open

- The place and time are proposed (an outside disk, once a day); switching it on waits for Adrian's yes.
- The Obsidian vault and the Files folders are outside the home and are not covered by this tool.
