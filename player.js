// A single clock drives every visible video, including the three-way comparison.
export class SyncedPlayer {
  constructor(container, onState) {
    this.container = container;
    this.onState = onState;
    this.tracks = [];
    this.generation = 0;
    this.pendingTime = 0;
    this.duration = 0;
    this.playing = false;
    this.loading = false;
    this.frame = 0;
    this.fps = 30;
    this.controller = null;
  }

  get time() {
    return this.loading || !this.playing ? this.pendingTime : (this.readyTracks[0]?.video.currentTime ?? this.pendingTime);
  }

  get readyTracks() {
    return this.tracks.filter(track => track.ready && !track.failed);
  }

  notify(message) {
    this.onState({
      time: this.time, duration: this.duration, playing: this.playing,
      loading: this.loading, available: this.readyTracks.length,
      missing: this.tracks.filter(track => track.failed).length, message,
    });
  }

  makeTrack(spec) {
    const card = document.createElement("figure");
    card.className = "video-card" + (spec.key === "source" ? "" : " relit");
    card.dataset.track = spec.key;
    const caption = document.createElement("figcaption");
    caption.className = "video-title";
    const name = document.createElement("span");
    name.className = "video-name";
    name.textContent = spec.title;
    const detail = document.createElement("span");
    detail.className = "video-caption";
    detail.textContent = spec.caption;
    caption.append(name, detail);
    const stage = document.createElement("div");
    stage.className = "video-stage";
    const picture = document.createElement("div");
    picture.className = "video-picture";
    const video = document.createElement("video");
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.disablePictureInPicture = true;
    video.setAttribute("aria-label", spec.title + " video");
    if (spec.poster) video.poster = spec.poster;
    const overlay = document.createElement("div");
    overlay.className = "video-overlay loading";
    const spinner = document.createElement("span");
    spinner.className = "spinner";
    spinner.setAttribute("aria-hidden", "true");
    const message = document.createElement("p");
    message.textContent = "Loading video…";
    overlay.append(spinner, message);
    picture.append(video, overlay);
    stage.append(picture);
    card.append(caption, stage);
    const track = { ...spec, card, video, overlay, ready: false, failed: false };
    video.addEventListener("error", () => {
      if (!this.tracks.includes(track)) return;
      this.showMissing(track);
      this.updateDuration();
      this.notify();
    });
    video.addEventListener("ended", () => {
      if (this.playing && this.tracks.includes(track)) this.pause();
    });
    if (spec.src) video.src = spec.src;
    return track;
  }

  showMissing(track) {
    track.failed = true;
    track.ready = false;
    track.video.pause();
    track.video.hidden = true;
    track.overlay.className = "video-overlay";
    track.overlay.replaceChildren();
    const title = document.createElement("span");
    title.className = "missing-title";
    title.textContent = track.src ? "Video unavailable" : "Video not added yet";
    const text = document.createElement("p");
    text.textContent = "Check the MP4 path in manifest.json and add the file here:";
    const filename = document.createElement("code");
    filename.textContent = track.src || "No video path configured";
    text.append(filename);
    track.overlay.append(title, text);
    track.overlay.hidden = false;
  }

  waitFor(video, event, signal) {
    return new Promise((resolve, reject) => {
      const finish = error => {
        clearTimeout(timeout);
        clearInterval(poll);
        video.removeEventListener(event, success);
        video.removeEventListener("error", failure);
        signal.removeEventListener("abort", aborted);
        error ? reject(error) : resolve();
      };
      const success = () => finish();
      const failure = () => finish(new Error("Video could not be decoded"));
      const aborted = () => finish(new DOMException("Superseded", "AbortError"));
      const timeout = setTimeout(() => finish(new Error("Video loading timed out")), 15000);
      const check = () => {
        if (signal.aborted) aborted();
        else if (video.error) failure();
        else if ((event === "loadedmetadata" && video.readyState >= 1) ||
                 (event === "loadeddata" && video.readyState >= 2) ||
                 (event === "seeked" && !video.seeking && video.readyState >= 2)) success();
      };
      const poll = setInterval(check, 50);
      video.addEventListener(event, success, { once: true });
      video.addEventListener("error", failure, { once: true });
      signal.addEventListener("abort", aborted, { once: true });
      check();
    });
  }

  async prepare(track, signal) {
    const video = track.video;
    if (!track.src) throw new Error("Missing path");
    if (video.readyState < 1) await this.waitFor(video, "loadedmetadata", signal);
    if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error("Invalid duration");
    const target = Math.min(this.pendingTime, Math.max(0, video.duration - 1 / this.fps));
    if (Math.abs(video.currentTime - target) > .005) {
      video.currentTime = target;
    }
    if (video.seeking) await this.waitFor(video, "seeked", signal);
    if (video.readyState < 2) await this.waitFor(video, "loadeddata", signal);
    if (signal.aborted) throw new DOMException("Superseded", "AbortError");
    track.ready = true;
    track.failed = false;
    video.hidden = false;
    track.overlay.hidden = true;
  }

  async setMedia(specs, { reset = false, fps = 30 } = {}) {
    const position = reset ? 0 : this.time;
    const resume = this.playing;
    this.controller?.abort();
    this.controller = new AbortController();
    const signal = this.controller.signal;
    const generation = ++this.generation;
    cancelAnimationFrame(this.frame);
    this.tracks.forEach(track => track.video.pause());
    this.pendingTime = position;
    this.playing = resume;
    this.loading = true;
    this.fps = fps;
    const previous = this.tracks;
    this.tracks = specs.map(spec => {
      const track = previous.find(item => item.key === spec.key && item.src === spec.src && !item.failed);
      if (!track) return this.makeTrack(spec);
      track.title = spec.title;
      track.card.querySelector(".video-name").textContent = spec.title;
      track.card.querySelector(".video-caption").textContent = spec.caption;
      track.video.setAttribute("aria-label", spec.title + " video");
      return track;
    });
    for (const track of previous) {
      if (this.tracks.includes(track)) continue;
      track.video.removeAttribute("src");
      track.video.load();
      track.card.remove();
    }
    this.container.replaceChildren(...this.tracks.map(track => track.card));
    this.notify();
    await Promise.all(this.tracks.map(async track => {
      try {
        await this.prepare(track, signal);
      } catch (error) {
        if (!signal.aborted) this.showMissing(track);
      }
    }));
    if (generation !== this.generation) return;
    this.loading = false;
    this.updateDuration();
    this.seek(this.pendingTime);
    if (this.playing) await this.play();
    else this.notify();
  }

  updateDuration() {
    const values = this.readyTracks.map(track => track.video.duration).filter(Number.isFinite);
    this.duration = values.length ? Math.min(...values) : 0;
  }

  seek(value) {
    const limit = Math.max(0, this.duration - 1 / this.fps);
    const time = Math.max(0, Math.min(Number(value) || 0, limit));
    this.pendingTime = time;
    this.readyTracks.forEach(track => {
      if (Math.abs(track.video.currentTime - time) > .0001) track.video.currentTime = time;
    });
    this.notify();
  }

  async play() {
    this.playing = true;
    if (this.loading) { this.notify(); return; }
    if (!this.readyTracks.length) { this.playing = false; this.notify(); return; }
    if (this.time >= this.duration - 1 / this.fps) this.seek(0);
    const generation = this.generation;
    const attempts = await Promise.allSettled(this.readyTracks.map(track => track.video.play()));
    if (generation !== this.generation || !this.playing) return;
    if (attempts.some(result => result.status === "rejected")) {
      this.pause();
      this.notify("Playback was blocked. Press Play to try again.");
      return;
    }
    cancelAnimationFrame(this.frame);
    this.tick();
  }

  pause() {
    if (this.playing && !this.loading && this.readyTracks.length) this.pendingTime = this.time;
    this.playing = false;
    cancelAnimationFrame(this.frame);
    this.tracks.forEach(track => track.video.pause());
    this.notify();
  }

  toggle() {
    if (this.playing) this.pause();
    else void this.play();
  }

  tick() {
    if (!this.playing || this.loading) return;
    const ready = this.readyTracks;
    const leader = ready[0]?.video;
    if (!leader) { this.pause(); return; }
    this.pendingTime = leader.currentTime;
    if (leader.currentTime >= this.duration - .02) {
      this.pause();
      return;
    }
    for (const track of ready.slice(1)) {
      if (Math.abs(track.video.currentTime - leader.currentTime) > .06) {
        track.video.currentTime = leader.currentTime;
      }
    }
    // Buffering pauses the entire group until every visible video is ready again.
    if (ready.some(track => track.video.readyState < 3 || track.video.seeking)) {
      ready.forEach(track => track.video.pause());
      this.frame = requestAnimationFrame(() => this.recover());
      this.notify("Buffering synchronized videos…");
      return;
    }
    this.notify();
    this.frame = requestAnimationFrame(() => this.tick());
  }

  recover() {
    if (!this.playing || this.loading) return;
    if (this.readyTracks.every(track => track.video.readyState >= 3 && !track.video.seeking)) {
      void this.play();
    } else {
      this.frame = requestAnimationFrame(() => this.recover());
    }
  }
}
