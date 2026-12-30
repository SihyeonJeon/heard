import { stream } from "./socket";
export function speak(text: string) {
  window.speechSynthesis?.speak(new SpeechSynthesisUtterance(text));
}
export async function listen(
  mint: () => Promise<string>,
  names: string[],
  hear: (s: string) => void,
  onStop: () => void,
) {
  const mic = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1 },
  });
  let audio: AudioContext | undefined,
    ws: ReturnType<typeof stream> | undefined,
    stopped = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    mic.getTracks().forEach((t) => t.stop());
    ws?.stop();
    void audio?.close();
    window.removeEventListener("pagehide", stop);
    document.removeEventListener("visibilitychange", hide);
    onStop();
  }
  function hide() {
    if (document.hidden) stop();
  }
  window.addEventListener("pagehide", stop);
  document.addEventListener("visibilitychange", hide);
  try {
    audio = new AudioContext({ sampleRate: 16000 });
    await audio.resume();
    await audio.audioWorklet.addModule(new URL("./pcm.js", import.meta.url));
    const token = await mint();
    if (!token) throw Error("Token refused");
    if (stopped) return stop;
    ws = stream(token, names, hear);
    await ws.ready;
    if (stopped) return stop;
    const node = new AudioWorkletNode(audio, "pcm", {
      channelCount: 1,
      channelCountMode: "explicit",
    });
    node.port.onmessage = (e) => ws?.send(e.data);
    audio.createMediaStreamSource(mic).connect(node).connect(audio.destination);
    return stop;
  } catch (err) {
    stop();
    throw err;
  }
}
