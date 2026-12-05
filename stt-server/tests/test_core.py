import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import pytest  # noqa: E402

import core  # noqa: E402

DAY = core.DAY_MS


def test_languages_and_routing():
    assert core.check_lang("TE") == "te"
    assert core.engine_for("te") == "indic" and core.engine_for("hi") == "indic"
    assert core.engine_for("en") == "whisper"
    with pytest.raises(core.SttError) as e:
        core.check_lang("fr")
    assert e.value.status == 400


def test_size_and_duration():
    core.check_size(1000)
    for n in (0, core.MAX_BYTES + 1):
        with pytest.raises(core.SttError):
            core.check_size(n)
    core.check_duration(5)
    for s in (0, 0.1, core.MAX_SECONDS + 5):
        with pytest.raises(core.SttError):
            core.check_duration(s)


def test_ffmpeg_args_make_16k_mono_wav():
    a = core.ffmpeg_args("in", "out.wav")
    assert a[0] == "ffmpeg" and a[-1] == "out.wav"
    assert a[a.index("-ar") + 1] == "16000" and a[a.index("-ac") + 1] == "1"
    assert "-t" in a


def test_plan_matches_billing_js():
    now = 10 * DAY
    assert core.plan_ok({"status": "trial", "trialEnds": now + 1}, now)
    assert not core.plan_ok({"status": "trial", "trialEnds": now - 1}, now)
    assert core.plan_ok({"status": "authenticated"}, now)
    assert core.plan_ok({"status": "active", "periodEnd": now - 2 * DAY}, now)
    assert not core.plan_ok({"status": "active", "periodEnd": now - 4 * DAY}, now)
    assert core.plan_ok({"status": "pending", "periodEnd": now - DAY}, now)
    assert core.plan_ok({"status": "cancelled", "periodEnd": now + 1}, now)
    assert not core.plan_ok({"status": "cancelled", "periodEnd": now - 1}, now)
    assert not core.plan_ok(None, now) and not core.plan_ok({"status": "halted"}, now)


def test_bearer_and_origins():
    assert core.bearer("Bearer abc.def") == "abc.def"
    with pytest.raises(core.SttError):
        core.bearer("abc")
    assert core.origins("https://a.web.app, *, ftp://x, http://localhost:5000/") == ["https://a.web.app", "http://localhost:5000"]


def test_rate_limiter():
    t = [1000.0]
    rl = core.RateLimiter(per_minute=2, per_day=3, clock=lambda: t[0])
    rl.take("u"); rl.take("u")
    with pytest.raises(core.SttError) as e:
        rl.take("u")
    assert e.value.code == "slow_down"
    rl.take("v")  # other users are separate
    t[0] += 61
    rl.take("u")
    t[0] += 61
    with pytest.raises(core.SttError) as e:
        rl.take("u")
    assert e.value.code == "daily_limit"


def test_clean_text():
    assert core.clean_text("  నమస్తే \n  అండి ") == "నమస్తే అండి"
