using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.HolyArrsRequests.Api;

/// <summary>
/// Per-user request rules (who may request, who needs approval, 4K, weekly limits), like Seerr's user permissions.
/// HolyArrs only knows the API key's owner, so requests that need approval wait here until an admin approves them.
/// </summary>
public partial class HolyArrsRequestsController
{
    private static string HeldPath => Path.Combine(Plugin.Instance!.DataFolderPath, "held.json");

    /// <summary>The rules that apply to the signed-in person.</summary>
    private RequestRules RulesFor(Jellyfin.Database.Implementations.Entities.User? user)
    {
        var cfg = Plugin.Instance!.Configuration;
        if (User.IsInRole("Administrator"))
        {
            return new RequestRules(true, true, true, 0, 0, true, 0, string.Empty, true);
        }

        var own = user is null ? null : cfg.UserRules?.FirstOrDefault(r => string.Equals(r.UserId, user.Id.ToString("N"), StringComparison.OrdinalIgnoreCase));
        return own is null
            ? new RequestRules(cfg.AllowAllUsers, cfg.DefaultAutoApprove, cfg.DefaultAllow4K, Math.Max(0, cfg.DefaultMovieLimit), Math.Max(0, cfg.DefaultShowLimit), false, Math.Max(0, cfg.DefaultSeasonLimit), cfg.DefaultQuality ?? string.Empty, cfg.DefaultCanReport)
            : new RequestRules(own.CanRequest, own.AutoApprove, own.Allow4K, Math.Max(0, own.MovieLimit), Math.Max(0, own.ShowLimit), false, Math.Max(0, own.SeasonLimit), own.DefaultQuality ?? string.Empty, own.CanReport);
    }

    private static bool Is4K(string? quality) =>
        quality is not null && (quality.Contains("4k", StringComparison.OrdinalIgnoreCase)
            || quality.Contains("2160", StringComparison.Ordinal)
            || quality.Contains("uhd", StringComparison.OrdinalIgnoreCase));

    /// <summary>Requests of one kind this person made in the last 7 days (sent or waiting), oldest first.</summary>
    private static async Task<List<DateTime>> UsedThisWeek(string userName, string kind)
    {
        var since = DateTime.UtcNow.AddDays(-7);
        var log = await ReadLog().ConfigureAwait(false);
        var held = await ReadHeld().ConfigureAwait(false);
        return log.Where(e => e.Kind == kind && e.At > since && string.Equals(e.User, userName, StringComparison.OrdinalIgnoreCase)).Select(e => e.At)
            .Concat(held.Where(h => h.State == "waiting" && h.Body.Kind == kind && h.At > since && string.Equals(h.User, userName, StringComparison.OrdinalIgnoreCase)).Select(h => h.At))
            .OrderBy(t => t)
            .ToList();
    }

    /// <summary>Seasons this person requested in the last 7 days (sent or waiting).</summary>
    private static async Task<int> SeasonsThisWeek(string userName)
    {
        var since = DateTime.UtcNow.AddDays(-7);
        var log = await ReadLog().ConfigureAwait(false);
        var held = await ReadHeld().ConfigureAwait(false);
        return log.Where(e => e.Kind == "show" && e.At > since && string.Equals(e.User, userName, StringComparison.OrdinalIgnoreCase)).Sum(e => Math.Max(1, e.SeasonCount))
            + held.Where(h => h.State == "waiting" && h.Body.Kind == "show" && h.At > since && string.Equals(h.User, userName, StringComparison.OrdinalIgnoreCase)).Sum(h => Math.Max(1, h.Body.SeasonCount));
    }

    /// <summary>How many seasons a request is for. A whole show counts the seasons that aren't here or requested yet; only new episodes counts as one.</summary>
    private async Task<int> CountSeasons(AskBody body)
    {
        if (body.Kind != "show")
        {
            return 0;
        }

        if (body.FutureOnly)
        {
            return 1;
        }

        if (body.Seasons is { Length: > 0 })
        {
            return body.Seasons.Distinct().Count();
        }

        var show = await Show(body.TmdbId!).ConfigureAwait(false) is OkObjectResult { Value: { } value } ? JsonSerializer.SerializeToNode(value) : null;
        var missing = (show?["seasons"] as JsonArray)?.Count(s => Int(s?["number"]) > 0 && Str(s?["state"]) is "none" or "partial") ?? 1;
        return Math.Max(1, missing);
    }

    /// <summary>How many requests of a kind are left this week, or null for no limit.</summary>
    private static async Task<(int? Left, int Limit, DateTime? FreesAt)> Allowance(RequestRules rules, string userName, string kind)
    {
        var limit = kind == "movie" ? rules.MovieLimit : rules.ShowLimit;
        if (limit <= 0)
        {
            return (null, 0, null);
        }

        var used = await UsedThisWeek(userName, kind).ConfigureAwait(false);
        var left = Math.Max(0, limit - used.Count);
        return (left, limit, used.Count > 0 ? used[Math.Max(0, used.Count - limit)].AddDays(7) : null);
    }

    /// <summary>A line for the request window: approval and what's left this week.</summary>
    private async Task<string?> RulesNote(RequestRules rules, string userName, string kind)
    {
        if (rules.Admin)
        {
            return null;
        }

        var parts = new List<string>();
        if (!rules.AutoApprove)
        {
            parts.Add("An admin approves your requests before they download");
        }

        var (left, limit, _) = await Allowance(rules, userName, kind).ConfigureAwait(false);
        if (left is not null)
        {
            var noun = kind == "movie" ? "movie" : "show";
            parts.Add($"{left} of {limit} {noun} requests left this week");
        }

        if (kind == "show" && rules.SeasonLimit > 0)
        {
            var used = await SeasonsThisWeek(userName).ConfigureAwait(false);
            parts.Add($"{Math.Max(0, rules.SeasonLimit - used)} of {rules.SeasonLimit} seasons left this week");
        }

        return parts.Count == 0 ? null : string.Join(" · ", parts);
    }

    /// <summary>Checks the rules before a request. Returns an error to send back, or null when it may go ahead.</summary>
    private async Task<ObjectResult?> CheckRules(RequestRules rules, string userName, AskBody body)
    {
        if (!rules.CanRequest)
        {
            return StatusCode(403, new { error = "Requests are turned off for your account." });
        }

        if (!rules.Allow4K && Is4K(body.Quality))
        {
            return StatusCode(403, new { error = "Your account can't request 4K." });
        }

        var (left, limit, freesAt) = await Allowance(rules, userName, body.Kind!).ConfigureAwait(false);
        if (left is 0)
        {
            var noun = body.Kind == "movie" ? "movie" : "show";
            var when = freesAt is DateTime f ? " The next one frees up " + f.ToLocalTime().ToString("dddd d MMMM, HH:mm") + "." : string.Empty;
            return StatusCode(429, new { error = $"You've used all {limit} {noun} requests for this week.{when}" });
        }

        if (body.Kind == "show" && rules.SeasonLimit > 0)
        {
            var seasonsLeft = Math.Max(0, rules.SeasonLimit - await SeasonsThisWeek(userName).ConfigureAwait(false));
            if (body.SeasonCount > seasonsLeft)
            {
                return StatusCode(429, new { error = $"That's {body.SeasonCount} season{(body.SeasonCount == 1 ? string.Empty : "s")}, and you have {seasonsLeft} of {rules.SeasonLimit} left this week." });
            }
        }

        return null;
    }

    /// <summary>Keeps a request until an admin approves it.</summary>
    private async Task<ActionResult> Hold(Jellyfin.Database.Implementations.Entities.User user, AskBody body, string what)
    {
        var entry = new HeldAsk
        {
            Id = Guid.NewGuid().ToString("N")[..12],
            UserId = user.Id.ToString("N"),
            User = user.Username,
            Body = body,
            What = what,
            At = DateTime.UtcNow,
            State = "waiting"
        };
        await UpdateStore<List<HeldAsk>>(HeldPath, list =>
        {
            // Turned-down requests are kept for 30 days so the person sees why.
            list.RemoveAll(h => h.State != "waiting" && h.DecidedAt < DateTime.UtcNow.AddDays(-30));
            list.Add(entry);
        }).ConfigureAwait(false);
        _logger.LogInformation("{User} requested {Name} tmdb:{Id} ({What}); waiting for an admin", user.Username, body.Name, body.TmdbId, what);
        return Ok(new { ok = true, held = true, state = "Waiting for approval" });
    }

    /// <summary>Admins: approve (send to HolyArrs) or turn down a request that waits in Jellyfin.</summary>
    [HttpPost("Held/{id}/Decide")]
    public async Task<ActionResult> DecideHeld([FromRoute] string id, [FromQuery] bool approve, [FromQuery] string? reason)
    {
        var (ok, error) = CheckReady();
        if (!ok)
        {
            return StatusCode(503, new { error });
        }

        if (!User.IsInRole("Administrator"))
        {
            return StatusCode(403, new { error = "Only Jellyfin admins can approve requests." });
        }

        using var pending = PendingAction.Start("held:" + id);
        if (!pending.Acquired)
        {
            return Conflict(new { error = "This request is already being processed." });
        }

        var by = CurrentUser()?.Username ?? "API key";
        var held = await ReadHeld().ConfigureAwait(false);
        var entry = held.FirstOrDefault(h => h.Id == id && h.State == "waiting");
        if (entry is null)
        {
            return NotFound(new { error = "That request is gone." });
        }

        if (approve)
        {
            try
            {
                var result = await SendAsk(entry.Body, entry.User, entry.What).ConfigureAwait(false);
                if (result is ObjectResult { StatusCode: not (>= 200 and < 300) })
                {
                    return result;
                }
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
            {
                _logger.LogWarning(ex, "Could not reach HolyArrs");
                return StatusCode(502, new { error = "Could not reach HolyArrs." });
            }
        }

        await UpdateStore<List<HeldAsk>>(HeldPath, list =>
        {
            var e = list.FirstOrDefault(h => h.Id == id);
            if (e is null)
            {
                return;
            }

            if (approve)
            {
                // It's a HolyArrs request now, and shows up (and notifies) as one.
                list.Remove(e);
            }
            else
            {
                e.State = "turned_down";
                e.DecidedAt = DateTime.UtcNow;
                e.DecidedBy = by;
                e.Reason = Truncate(reason?.Trim(), 300);
            }
        }).ConfigureAwait(false);

        if (!approve)
        {
            await SaveReason(entry.Body.Kind, entry.Body.TmdbId, reason).ConfigureAwait(false);
        }

        _logger.LogInformation("{By} {Action} {User}'s request for {Name}", by, approve ? "approved" : "turned down", entry.User, entry.Body.Name);
        return Ok(new { ok = true });
    }

    /// <summary>Take back a request that waits in Jellyfin: members their own, admins any (also clears turned-down ones).</summary>
    [HttpPost("Held/{id}/Cancel")]
    public async Task<ActionResult> CancelHeld([FromRoute] string id)
    {
        var user = CurrentUser();
        var isAdmin = User.IsInRole("Administrator");
        if (user is null && !isAdmin)
        {
            return Unauthorized();
        }

        using var pending = PendingAction.Start("held:" + id);
        if (!pending.Acquired)
        {
            return Conflict(new { error = "This request is already being processed." });
        }

        var found = false;
        var allowed = false;
        await UpdateStore<List<HeldAsk>>(HeldPath, list =>
        {
            var e = list.FirstOrDefault(h => h.Id == id);
            found = e is not null;
            allowed = e is not null && (isAdmin || (string.Equals(e.UserId, user?.Id.ToString("N"), StringComparison.OrdinalIgnoreCase) && e.State == "waiting"));
            if (allowed)
            {
                list.Remove(e!);
            }
        }).ConfigureAwait(false);

        if (!found)
        {
            return NotFound(new { error = "That request is gone." });
        }

        if (!allowed)
        {
            return StatusCode(403, new { error = "You can only cancel your own requests while they wait for approval." });
        }

        _logger.LogInformation("{User} removed a waiting request {Id}", user?.Username ?? "API key", id);
        return Ok(new { ok = true });
    }

    /// <summary>Waiting and turned-down requests kept in Jellyfin, as rows for the Requests tab.</summary>
    private async Task<List<object>> HeldRows(Jellyfin.Database.Implementations.Entities.User? user, bool everyone, bool isAdmin)
    {
        var held = await ReadHeld().ConfigureAwait(false);
        var myId = user?.Id.ToString("N");
        var rows = new List<object>();
        foreach (var h in held.OrderByDescending(h => h.At))
        {
            var mine = string.Equals(h.UserId, myId, StringComparison.OrdinalIgnoreCase);
            if (!everyone && !mine)
            {
                continue;
            }

            // Members on one HolyArrs never see held requests bound for the other server.
            if (!isAdmin && !mine && !string.Equals(TargetFor(h.User).Key, Target.Key, StringComparison.Ordinal))
            {
                continue;
            }

            var b = h.Body;
            var waiting = h.State == "waiting";
            rows.Add(new
            {
                id = 0,
                actionPath = "Held/" + h.Id,
                held = true,
                kind = b.Kind,
                tmdbId = b.TmdbId,
                name = b.Name,
                year = (int?)null,
                poster = b.Poster,
                state = waiting ? "asked" : "turned_down",
                stateLabel = waiting ? "Waiting for approval" : "Turned down",
                seasons = b.Kind == "show" && !b.FutureOnly ? SeasonWords(b.Seasons) : null,
                futureOnly = b.FutureOnly,
                quality = Is4K(b.Quality) ? "4K" : null,
                askedAt = h.At.ToString("o"),
                availableAt = (string?)null,
                askedBy = h.User,
                askedByPeople = new[] { new { id = h.UserId, name = h.User, mine } },
                jellyfinId = b.Kind is "movie" or "show" && b.TmdbId is not null ? FindJellyfinItem(b.Kind, b.TmdbId, user) : null,
                download = (object?)null,
                canCancel = isAdmin || (mine && waiting),
                canDecide = isAdmin && waiting,
                reason = waiting || !(isAdmin || mine) ? null : h.Reason
            });
        }

        return rows;
    }

    private static string SeasonWords(int[]? seasons)
    {
        if (seasons is not { Length: > 0 })
        {
            return "all seasons";
        }

        var list = seasons.Distinct().OrderBy(s => s).ToList();
        return (list.Count == 1 ? "season " : "seasons ") + string.Join(", ", list);
    }

    /// <summary>This person's requests that wait or were turned down in Jellyfin, for notices: "held:id" -> state.</summary>
    private static async Task<Dictionary<string, (string State, string? Name, string? Reason)>> HeldStates(Jellyfin.Database.Implementations.Entities.User user)
    {
        var held = await ReadHeld().ConfigureAwait(false);
        return held.Where(h => string.Equals(h.UserId, user.Id.ToString("N"), StringComparison.OrdinalIgnoreCase))
            .ToDictionary(h => "held:" + h.Id, h => (h.State == "waiting" ? "asked" : "turned_down", h.Body.Name, h.Reason), StringComparer.Ordinal);
    }

    // Waiting requests, with each person's name as it is now.
    private static async Task<List<HeldAsk>> ReadHeld()
    {
        var held = await ReadStore<List<HeldAsk>>(HeldPath).ConfigureAwait(false);
        held.ForEach(h => h.User = UserNames.NameOf(h.UserId, h.User));
        return held;
    }

    // Problem reports, with each person's name as it is now.
    private static async Task<List<ReportEntry>> ReadReports()
    {
        var reports = await ReadStore<List<ReportEntry>>(ReportsPath).ConfigureAwait(false);
        reports.ForEach(r => r.User = UserNames.NameOf(r.UserId, r.User));
        return reports;
    }

    /// <summary>Adds what older requests and reports lack: the user id, so they stay with the person after a rename, and which HolyArrs they went to.</summary>
    internal static async Task AddUserIds()
    {
        await ChangeLog(log => log.ForEach(e =>
        {
            e.UserId ??= UserNames.IdOf(e.User);
            e.Server ??= TargetFor(UserNames.NameOf(e.UserId, e.User)).Key;
        })).ConfigureAwait(false);
        await UpdateStore<List<ReportEntry>>(ReportsPath, list => list.ForEach(r =>
        {
            r.UserId ??= UserNames.IdOf(r.User);
            r.Server ??= ReportServer(r);
        })).ConfigureAwait(false);
    }

    /// <summary>How many requests wait in Jellyfin for an admin.</summary>
    private static async Task<int> WaitingCount()
    {
        var held = await ReadHeld().ConfigureAwait(false);
        return held.Count(h => h.State == "waiting");
    }

    private sealed record RequestRules(bool CanRequest, bool AutoApprove, bool Allow4K, int MovieLimit, int ShowLimit, bool Admin, int SeasonLimit, string DefaultQuality, bool CanReport);

    public class HeldAsk
    {
        public string Id { get; set; } = string.Empty;

        public string UserId { get; set; } = string.Empty;

        public string User { get; set; } = string.Empty;

        public AskBody Body { get; set; } = new();

        public string What { get; set; } = string.Empty;

        public DateTime At { get; set; }

        public string State { get; set; } = "waiting";

        public DateTime DecidedAt { get; set; }

        public string? DecidedBy { get; set; }

        public string? Reason { get; set; }
    }
}
