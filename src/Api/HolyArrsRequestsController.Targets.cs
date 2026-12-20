using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Threading;

namespace Jellyfin.Plugin.HolyArrsRequests.Api;

/// <summary>
/// Which HolyArrs a person's requests go to. Everyone uses the main one, except the people
/// listed for the second one (for example a French HolyArrs for French-speaking users).
/// </summary>
public partial class HolyArrsRequestsController
{
    private static readonly ConcurrentDictionary<string, TargetCache> Caches = new(StringComparer.Ordinal);

    // Set when the work is done on someone else's behalf (an admin approving a held request).
    private HolyArrsTarget? _forcedTarget;

    /// <summary>The HolyArrs this request talks to: the one for the signed-in person.</summary>
    private HolyArrsTarget Target => _forcedTarget ??= TargetFor(CurrentUser()?.Username);

    /// <summary>Per-HolyArrs caches, so two instances never mix title ids or download progress.</summary>
    private TargetCache Cache => Target.Cache;

    /// <summary>The main HolyArrs.</summary>
    internal static HolyArrsTarget MainTarget()
    {
        var cfg = Plugin.Instance!.Configuration;
        return new HolyArrsTarget("main", cfg.HolyArrsUrl, cfg.ApiKey, cfg.HolyArrsWebUrl, "HolyArrs");
    }

    /// <summary>The second HolyArrs, or null when it isn't fully set up.</summary>
    internal static HolyArrsTarget? SecondTarget()
    {
        var cfg = Plugin.Instance!.Configuration;
        if (string.IsNullOrWhiteSpace(cfg.SecondHolyArrsUrl) || string.IsNullOrWhiteSpace(cfg.SecondApiKey) || SecondUserNames().Count == 0)
        {
            return null;
        }

        var name = string.IsNullOrWhiteSpace(cfg.SecondName) ? "Second HolyArrs" : cfg.SecondName.Trim();
        return new HolyArrsTarget("second", cfg.SecondHolyArrsUrl, cfg.SecondApiKey, cfg.SecondHolyArrsWebUrl, name);
    }

    /// <summary>Every HolyArrs that is set up, main first.</summary>
    internal static List<HolyArrsTarget> AllTargets()
    {
        var list = new List<HolyArrsTarget> { MainTarget() };
        if (SecondTarget() is { } second)
        {
            list.Add(second);
        }

        return list;
    }

    /// <summary>The HolyArrs for a Jellyfin user name; the main one unless the name is on the second one's list.</summary>
    internal static HolyArrsTarget TargetFor(string? userName)
    {
        if (!string.IsNullOrWhiteSpace(userName) && SecondUserNames().Contains(userName.Trim()) && SecondTarget() is { } second)
        {
            return second;
        }

        return MainTarget();
    }

    private static HashSet<string> SecondUserNames() =>
        (Plugin.Instance!.Configuration.SecondUsers ?? string.Empty)
            .Split(new[] { ',', ';', '\n' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

    /// <summary>One HolyArrs: where it is, its key, and its caches.</summary>
    internal sealed record HolyArrsTarget(string Key, string Url, string ApiKey, string WebUrl, string Name)
    {
        public string BaseUrl => Url.TrimEnd('/');

        public string BrowserUrl => string.IsNullOrWhiteSpace(WebUrl) ? Url : WebUrl;

        public TargetCache Cache => Caches.GetOrAdd(Key + "|" + BaseUrl, _ => new TargetCache());
    }

    /// <summary>Things remembered for a short while about one HolyArrs.</summary>
    internal sealed class TargetCache
    {
        public object ProgressLock { get; } = new();

        public DateTime ProgressAt { get; set; } = DateTime.MinValue;

        public List<ProgressRow> Progress { get; set; } = new();

        public SemaphoreSlim TitlesLock { get; } = new(1, 1);

        public Dictionary<string, int> TitlesByTmdb { get; set; } = new(StringComparer.Ordinal);

        public DateTime TitlesAt { get; set; } = DateTime.MinValue;

        public ConcurrentDictionary<int, (string? Kind, string? Tmdb)> TitleIds { get; } = new();
    }
}
