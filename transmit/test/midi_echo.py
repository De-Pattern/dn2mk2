"""Linux only, for midi_linux.js: an ALSA client named as the instrument is, which sends every SysEx it gets back"""
import time, rtmidi
o = rtmidi.MidiOut(rtmidi.API_LINUX_ALSA, name="Elektron Digitone II"); o.open_virtual_port("Elektron Digitone II MIDI 1")
i = rtmidi.MidiIn(rtmidi.API_LINUX_ALSA, name="Elektron Digitone II in"); i.ignore_types(sysex=False); i.open_virtual_port("Elektron Digitone II MIDI 1")
i.set_callback(lambda e, d: o.send_message(e[0]))
while True: time.sleep(1)
