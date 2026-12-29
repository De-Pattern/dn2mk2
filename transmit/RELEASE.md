**Transmit** moves samples and folders between your computer and a Digitone II running RIFT or the DN2 mk2 mod.

- **Windows:** download the file ending in **.exe** and run it: no installer. Windows warns about it because it is not signed: **More info**, then **Run anyway**.
- **Mac:** coming soon.
- **Linux:** coming soon.
- Set USB CONFIG on the Digitone to USB MIDI or Overbridge, and close Elektron Transfer and any browser tab that uses it.
- Copying from the Digitone to the computer needs RIFT v0.59 or later. 
- **Keep stereo** (next to Places) sends stereo files with both channels. Only the DN2 mk2 mod's stereo test builds play those; on any other firmware the app sends them in mono and says so.
- **Deleting from the +Drive cannot be undone.** Back up first.
- Long exports can still make the Digitone go quiet: unplug its USB cable and plug it back in, and the export goes on from where it was. If it does not, switch USB CONFIG on the Digitone to another setting and back.
- **New in 0.2.1: back up your projects, presets and kits.** Pick them in the +Drive's list, or press **Back up everything**, with or without the samples. Every backup goes in its own folder and says which firmware and version it came from, with a link to that build and a log. It only reads from the Digitone. **Putting a backup back is not in Transmit yet**; keep your Elektron Transfer backups as well.
- **Finds the Digitone whatever your computer calls its MIDI ports.** Some Macs give them other names.
- **Since 0.1.8: a play button on every file.** Hear a file on your computer before you send it. With **Keep stereo** ticked it plays both sides, else the mono mix that would be sent. Press it again to stop.
- **Since 0.1.7: a warning before you run out of folders.** The +Drive library holds 128 folders, subfolders included (250 from DN2 mk2 v1.20-t1 on; Transmit asks your Digitone which). Transmit now counts them before it sends, tells you if they won't all fit, and can send just what does.
- **Mycel, the shared patch pool, is inside Transmit.** Scroll down, or press **Patches** at the top. Listen to everybody's patches, load one onto a track, put your own sound back, and drop in your own. It needs the internet, and RIFT v0.59 or DN2 mk2 v0.83 or later. If you already use a name in the browser: **Drop a patch**, then **Use the same name in another browser or in Transmit**.
- Cancel single transfers or a selection (click, Shift + click, Ctrl or Command + click, then right click or **Cancel selected**).

**Early version, and we want your results.** Copying from the Digitone to the computer uses the same link as the web page, which has worked for one tester and stops part way on another unit. Tell us either way in the Discord's sample import channel: the firmware version, how many samples you copied, and, if it stopped, what is in Transmit's **Log** (it has a copy button).

Unofficial, and not made or endorsed by Elektron.
