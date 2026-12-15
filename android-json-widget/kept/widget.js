const URL = "https://httpbin.org/json";
const M = Modifier, P = ColorProvider, { Normal, SemiBold, Bold } = FontWeight, mid = Alignment.CenterVertically;
const K = { ground: P("#BDEFD8", "#0D3D2F"), ink: P("#0B3B2D", "#FFFFFF"), soft: P("#3B6C5B", "#B6C5C1"), accent: P("#0B5A41", "#8FE6BF"), track: P("#9FD0BB", "#365E52"), line: P("#79AB97", "#69877E") };
const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const fits = (room, pitch, ctx) => Math.max(1, Math.floor(room / (pitch * Math.min(ctx.fontScale, 1.2)) + (ctx.fontScale > 1 ? 0.15 : 0)));
const count = (n, one, many = one + "s") => n + " " + (+n === 1 ? one : many);
const heroSize = (value, room, most = 34) => [48, 34, 28].find(s => s <= most && [...String(value)].reduce((w, c) => w + (/[a-z .,:]/.test(c) ? 0.52 : c > "⹿" ? 1 : 0.6), 0) * s <= room * 0.92) ?? 20;
const clean = t => String(t ?? "").replace(/<[^>]*>/g, "").slice(0, 80);
const fit = StepBased => TextAutoSize.StepBased({ minFontSize: 11, maxFontSize: StepBased });

widget = {
  initialState: { title: "", author: "", slides: [] },
  refreshMinutes: 30,
  async load(ctx) {
    const res = await fetch(URL);
    if (!res.ok) throw new Error("status " + res.status);
    const show = (await res.json()).slideshow;
    if (!show || !Array.isArray(show.slides)) throw new Error("bad shape");
    ctx.state.title = clean(show.title);
    ctx.state.author = clean(show.author);
    ctx.state.date = clean(show.date);
    ctx.state.slides = show.slides.slice(0, 60).map((s, i) => ({ id: i + 1, title: clean(s.title), type: clean(s.type), lines: Array.isArray(s.items) ? s.items.slice(0, 4).map(clean) : [] }));
  },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  render(ctx) {
    const W = ctx.width, H = ctx.height, E = edge(ctx), s = ctx.state, all = s.slides, n = all.length;
    const tiny = H < 130, wide = ctx.size === "wide" && W >= 330 && H >= 160, tall = !wide && H >= 280, narrow = W - 2 * E < 130;
    const refresh = IconButton(M.size(40), { onClick: action("refresh") }, Icon("arrowClockwise", M.size(20), { tint: K.ink, contentDescription: "Refresh" }));
    const value = n ? count(n, "slide") : ctx.loadError ? "No data now" : "Loading";
    const hero = (room, most) => say(value, heroSize(value, room, most), Bold, K.ink, M, { maxLines: 2 });
    const bars = Row(M.fillMaxWidth().padding({ top: 10, bottom: 4 }), { horizontalArrangement: Arrangement.spacedBy(6) },
      n ? all.slice(0, 12).map(() => Box(M.weight(1).height(8).background(K.accent, CircleShape))) : Box(M.fillMaxWidth().height(8).background(K.track, CircleShape)));
    const info = n ? say(narrow ? s.title : s.title + " · " + s.author, 15, Normal, K.soft, M.padding({ top: 4 }), { maxLines: 3 }) : null;
    const label = say("Slides", W < 150 ? 13 : 15, Normal, K.soft, M.weight(1));
    const head = Row(M.fillMaxWidth().padding({ start: E, end: E - 12, top: E - 8 }), { verticalAlignment: mid }, label, refresh);
    const side = M.padding({ horizontal: E });

    if (tiny) return Surface({ color: K.ground, contentColor: K.ink }, Row(M.fillMaxSize().padding({ start: E, end: E - 12 }), { verticalAlignment: mid }, Box(M.weight(1), hero(W - 2 * E - 40, 28)), refresh));

    if (wide) {
      const k = Math.min(n, fits(H - 2 * E - 40, 60, ctx));
      const left = Column(M.weight(1).padding({ start: E, top: E }), say(s.title || "Slides", 15, Normal, K.soft), Spacer(M.height(4)), hero(W / 2 - E - 12, 34), bars);
      const right = Column(M.weight(1).padding({ end: E - 12, start: 12 }), Row(M.fillMaxWidth().padding({ top: E - 8 }), Spacer(M.weight(1)), refresh),
        all.slice(0, k).map(sl => Column(M.fillMaxWidth().padding({ end: 12, bottom: 14 }), { verticalArrangement: Arrangement.spacedBy(4) }, say(sl.title, 15, SemiBold, K.ink, M, { maxLines: 2 }), say(sl.type, 13, Normal, K.soft))));
      return Surface({ color: K.ground, contentColor: K.ink }, Row(M.fillMaxSize(), left, right));
    }

    const row = (i, sl) => Column(M.fillMaxWidth(), i ? HorizontalDivider(side, { color: K.line }) : null,
      Column(M.fillMaxWidth().padding({ horizontal: E, vertical: 12 }), { verticalArrangement: Arrangement.spacedBy(6) },
        say(sl.title, 15, SemiBold, K.ink, M, { maxLines: 3, autoSize: fit(15) }), say(sl.id + " · " + sl.type, 13, Normal, K.soft),
        sl.lines.map(t => say("· " + t, 13, Normal, K.soft, M, { maxLines: 3 }))));
    const top = Column(M.fillMaxWidth(), head, Box(side, hero(W - 2 * E)), Box(side, bars), n && tall ? Box(side, info) : null);
    const body = !n || H < 190 ? null : LazyColumn(M.weight(1).padding({ top: 8, bottom: 8 }), itemsIndexed(all, { key: (i, sl) => sl.id }, row));
    return Surface({ color: K.ground, contentColor: K.ink }, Column(M.fillMaxSize(), top, body));
  },
};
