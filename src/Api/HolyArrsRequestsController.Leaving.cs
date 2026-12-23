using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.HolyArrsRequests.Api;

/// <summary>Titles HolyArrs's clean-up rules are about to remove, and "Keep it".</summary>
public partial class HolyArrsRequestsController
{
    private static string KeptPath => Path.Combine(Plugin.Instance!.DataFolderPath, "kept.json");

    /// <summary>What leaves soon, among the titles this person can see in Jellyfin.</summary>
    [HttpGet("LeavingSoon")]
    public async Task<ActionResult> LeavingSoon()
    {
        var user = CurrentUser();
        if (user is null)
        {
            return Unauthorized();
        }

        var canKeep = MayKeep();
        if (!Plugin.Instance!.Configuration.ShowLeavingSoon || !CheckReady().Ok)
        {
            return Ok(new { canKeep, items = Array.Empty<object>() });
        }

        var leaving = LeavingRows(await GetJson("/api/v1/library/leaving-soon").ConfigureAwait(false));
        if (leaving.Count == 0)
        {
            return Ok(new { canKeep, items = Array.Empty<object>() });
        }

        // HolyArrs gives its own title ids; the TMDB ids lead to the title in Jellyfin.
        await TitlesByTmdb().ConfigureAwait(false);
        var items = new List<object>();
        foreach (var l in leaving.Take(60))
        {
            if (!Cache.TitleIds.TryGetValue(l.TitleId, out var t) || t.Tmdb is null || t.Kind is not ("movie" or "show")
                || FindJellyfinItem(t.Kind, t.Tmdb, user) is not { } jellyfinId)
            {
                continue;
            }

            items.Add(new { kind = t.Kind, tmdbId = t.Tmdb, name = l.Name, year = l.Year, jellyfinId, leavesAt = l.At.ToString("o", CultureInfo.InvariantCulture), episodes = l.Episodes });
        }

        return Ok(new { canKeep, items });
    }

    /// <summary>Keep a title that is about to leave (no clean-up rule touches it any more), or take that back.</summary>
    [HttpPost("LeavingSoon/Keep")]
    public async Task<ActionResult> Keep([FromBody] KeepBody body)
    {
        var (ok, error) = CheckReady();
        if (!ok)
        {
            return StatusCode(503, new { error });
        }

        var user = CurrentUser();
        if (user is null)
        {
            return Unauthorized();
        }

        if (!Plugin.Instance!.Configuration.ShowLeavingSoon || !MayKeep())
        {
            return StatusCode(403, new { error = "Only admins can keep titles." });
        }

        if (body?.Kind is not ("movie" or "show") || string.IsNullOrEmpty(body.TmdbId) || !DigitsRegex().IsMatch(body.TmdbId))
        {
            return BadRequest(new { error = "Bad request." });
        }

        var titles = await TitlesByTmdb().ConfigureAwait(false);
        if (!titles.TryGetValue(body.Kind + ":" + body.TmdbId, out var titleId) || FindJellyfinItem(body.Kind, body.TmdbId, user) is null)
        {
            return NotFound(new { error = "HolyArrs doesn't manage this title." });
        }

        var isAdmin = User.IsInRole("Administrator");
        var key = Target.Key + "|" + body.Kind + ":" + body.TmdbId;
        var id = user.Id.ToString("N");
        if (body.Keep)
        {
            // Members can only save what is really leaving, not mark the whole library.
            if (!isAdmin && LeavingRows(await GetJson("/api/v1/library/leaving-soon").ConfigureAwait(false)).All(l => l.TitleId != titleId))
            {
                return StatusCode(409, new { error = "This title isn't leaving any more." });
            }
        }
        else if (!isAdmin && !(await ReadStore<List<KeptEntry>>(KeptPath).ConfigureAwait(false)).Any(k => k.Key == key && k.UserId == id))
        {
            return StatusCode(403, new { error = "Only the person who kept it, or an admin, can undo this." });
        }

        try
        {
            var (status, text) = await Send(HttpMethod.Put, $"/api/v1/titles/{titleId}/keep", new JsonObject { ["keep"] = body.Keep }).ConfigureAwait(false);
            if (status is < 200 or > 299)
            {
                _logger.LogWarning("HolyArrs would not change Keep for {Key}: {Status} {Body}", key, status, Truncate(text, 200));
                return StatusCode(502, new { error = Str(ParseOrNull(text)?["error"]) ?? "HolyArrs refused." });
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            _logger.LogWarning(ex, "Could not reach HolyArrs");
            return StatusCode(502, new { error = "Could not reach HolyArrs." });
        }

        await UpdateStore<List<KeptEntry>>(KeptPath, all =>
        {
            all.RemoveAll(k => k.Key == key);
            if (body.Keep)
            {
                all.Add(new KeptEntry { Key = key, UserId = id, At = DateTime.UtcNow });
            }
        }).ConfigureAwait(false);
        _logger.LogInformation("{User} {Action} {Key}", user.Username, body.Keep ? "keeps" : "no longer keeps", key);
        return Ok(new { ok = true });
    }

    private bool MayKeep() => User.IsInRole("Administrator") || Plugin.Instance!.Configuration.EveryoneMayKeep;

    // One row per title, soonest first; single episodes that leave are counted under their show.
    private static List<LeavingRow> LeavingRows(JsonNode? data)
    {
        var rows = new Dictionary<int, LeavingRow>();
        void Add(JsonNode? n, string idKey, bool episode)
        {
            if (Int(n?[idKey]) is not int id || !DateTime.TryParse(Str(n!["leaves_at"]), CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out var at))
            {
                return;
            }

            if (!rows.TryGetValue(id, out var row))
            {
                rows[id] = new LeavingRow(id, Str(n["name"]) ?? "Unknown", Int(n["year"]), at, episode ? 1 : 0);
            }
            else if (row.Episodes > 0 && episode)
            {
                rows[id] = row with { Episodes = row.Episodes + 1, At = at < row.At ? at : row.At };
            }
        }

        foreach (var t in (data?["titles"] as JsonArray) ?? new JsonArray())
        {
            Add(t, "id", false);
        }

        foreach (var e in (data?["episodes"] as JsonArray) ?? new JsonArray())
        {
            Add(e, "title_id", true);
        }

        return rows.Values.OrderBy(r => r.At).ThenBy(r => r.Name, StringComparer.OrdinalIgnoreCase).ToList();
    }

    // Tells people when something they asked for is about to leave.
    private static async Task AddLeaving(Dictionary<string, (string State, Func<string?, Notice?> Message)> now, Dictionary<string, string> seen, List<HolyArrsTarget> targets, Dictionary<string, List<string>> askers, Func<HolyArrsTarget, string, string> prefix, ILogger logger)
    {
        if (!Plugin.Instance!.Configuration.ShowLeavingSoon)
        {
            return;
        }

        foreach (var target in targets)
        {
            var start = prefix(target, "leave");
            var data = await FetchJson("/api/v1/library/leaving-soon", logger, target).ConfigureAwait(false);
            if (data is null)
            {
                // No answer: remember what was known, so nothing is told twice.
                foreach (var (k, v) in seen.Where(s => s.Key.StartsWith(start, StringComparison.Ordinal)))
                {
                    now[k] = (v, _ => null);
                }

                continue;
            }

            var lookups = 0;
            foreach (var l in LeavingRows(data))
            {
                var key = start + l.TitleId;
                if (seen.ContainsKey(key))
                {
                    now[key] = ("leaving", _ => null);
                    continue;
                }

                // Each new one needs its TMDB id; the rest waits for the next round, 2 minutes later.
                if (++lookups > 20)
                {
                    break;
                }

                var title = await FetchJson("/api/v1/titles/" + l.TitleId, logger, target).ConfigureAwait(false);
                if (title is null)
                {
                    continue;
                }

                var kind = Str(title["kind"]) ?? "movie";
                var tmdb = Str(title["ids"]?["tmdb"]) ?? string.Empty;
                var who = askers.GetValueOrDefault(target.Key + "|" + kind + ":" + tmdb);
                now[key] = ("leaving", _ => who is not { Count: > 0 } ? null
                    : new Notice("leaving", "Leaving soon: " + NameYear(l.Name, l.Year), "It leaves on " + l.At.ToLocalTime().ToString("d MMMM", CultureInfo.InvariantCulture) + ". You can keep it on its page in Jellyfin.", null, string.Join(", ", who), kind, tmdb, When: l.At));
            }
        }
    }

    private sealed record LeavingRow(int TitleId, string Name, int? Year, DateTime At, int Episodes);

    public class KeepBody
    {
        [JsonPropertyName("kind")]
        public string? Kind { get; set; }

        [JsonPropertyName("tmdbId")]
        public string? TmdbId { get; set; }

        [JsonPropertyName("keep")]
        public bool Keep { get; set; } = true;
    }

    public class KeptEntry
    {
        public string Key { get; set; } = string.Empty;

        public string UserId { get; set; } = string.Empty;

        public DateTime At { get; set; }
    }
}
