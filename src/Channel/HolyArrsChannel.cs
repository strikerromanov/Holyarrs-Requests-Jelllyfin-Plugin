using System.Globalization;
using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Nodes;
using Jellyfin.Data;
using Jellyfin.Database.Implementations.Enums;
using MediaBrowser.Model.Drawing;
using Jellyfin.Plugin.HolyArrsRequests.Api;
using MediaBrowser.Controller.Channels;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.Providers;
using MediaBrowser.Model.Channels;
using MediaBrowser.Model.Entities;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.HolyArrsRequests.Channel;

/// <summary>
/// A "HolyArrs" channel for Jellyfin apps that don't show the web pages (Android TV, LG, Swiftfin):
/// downloads, requests and Discover rows as folders. Opening a "Request" folder sends the request.
/// It reuses the web endpoints, so the same request rules, approvals and HolyArrs routing apply.
/// </summary>
public class HolyArrsChannel : IChannel, IHasCacheKey
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly ILibraryManager _libraryManager;
    private readonly IUserManager _userManager;
    private readonly ILoggerFactory _loggerFactory;
    private readonly ILogger<HolyArrsChannel> _logger;
    private readonly IServiceProvider _services;

    public HolyArrsChannel(ILibraryManager libraryManager, IUserManager userManager, ILoggerFactory loggerFactory, IServiceProvider services)
    {
        _services = services;
        _libraryManager = libraryManager;
        _userManager = userManager;
        _loggerFactory = loggerFactory;
        _logger = loggerFactory.CreateLogger<HolyArrsChannel>();
    }

    public string Name => "HolyArrs";

    public string Description => "Request movies and shows, and follow your downloads.";

    // Changes whenever the plugin changes, so Jellyfin drops old cached folders.
    public string DataVersion => typeof(HolyArrsChannel).Assembly.GetName().Version?.ToString() ?? "1";

    public string HomePageUrl => "https://github.com/strikerromanov/Holyarrs-Requests-Jelllyfin-Plugin";

    public ChannelParentalRating ParentalRating => ChannelParentalRating.GeneralAudience;

    public InternalChannelFeatures GetChannelFeatures() => new()
    {
        ContentTypes = new List<ChannelMediaContentType> { ChannelMediaContentType.Movie, ChannelMediaContentType.Episode },
        MediaTypes = new List<ChannelMediaType> { ChannelMediaType.Video },
        MaxPageSize = 60
    };

    public bool IsEnabledFor(string userId)
    {
        var cfg = Plugin.Instance?.Configuration;
        return cfg is not null && cfg.EnableChannel && !string.IsNullOrWhiteSpace(cfg.HolyArrsUrl) && !string.IsNullOrWhiteSpace(cfg.ApiKey);
    }

    // Jellyfin keeps channel folders for hours. A short time slot per person keeps progress live
    // and means opening a Request folder again later really asks again.
    public string GetCacheKey(string? userId) => (userId ?? string.Empty) + "|" + (DateTime.UtcNow.Ticks / TimeSpan.FromSeconds(15).Ticks).ToString(CultureInfo.InvariantCulture);

    public IEnumerable<ImageType> GetSupportedChannelImages() => new[] { ImageType.Primary, ImageType.Thumb };

    public Task<DynamicImageResponse> GetChannelImage(ImageType type, CancellationToken cancellationToken)
    {
        var stream = typeof(HolyArrsChannel).Assembly.GetManifestResourceStream(typeof(Plugin).Namespace + ".Web.channel.png");
        return Task.FromResult(stream is null
            ? new DynamicImageResponse { HasImage = false }
            : new DynamicImageResponse { HasImage = true, Stream = stream, Format = ImageFormat.Png });
    }

    public async Task<ChannelItemResult> GetChannelItems(InternalChannelItemQuery query, CancellationToken cancellationToken)
    {
        // No person (Jellyfin's own scheduled channel refresh): show the top folders only, never act.
        var user = query.UserId == Guid.Empty ? null : _userManager.GetUserById(query.UserId);
        var fr = IsFrench(user);
        var items = new List<ChannelItemInfo>();
        var id = query.FolderId ?? string.Empty;
        try
        {
            if (id.Length == 0 || user is null)
            {
                Root(items, fr);
            }
            else
            {
                var parts = id.Split('|');
                var c = Controller(user);
                switch (parts[0])
                {
                    case "downloads":
                        await Downloads(c, items, fr).ConfigureAwait(false);
                        break;
                    case "requests":
                        await Requests(c, items, fr).ConfigureAwait(false);
                        break;
                    case "d" when parts.Length == 3:
                        await DiscoverRow(c, items, parts[1], parts[2] == "-" ? null : parts[2], fr).ConfigureAwait(false);
                        break;
                    case "t" when parts.Length == 3 && IsKind(parts[1]) && IsDigits(parts[2]):
                        await TitleActions(c, items, parts[1], parts[2], fr).ConfigureAwait(false);
                        break;
                    case "s" when parts.Length == 3 && IsDigits(parts[2]):
                        await Seasons(c, items, parts[2], parts[1] == "-" ? null : parts[1], fr).ConfigureAwait(false);
                        break;
                    case "a" when parts.Length == 5 && IsKind(parts[1]) && IsDigits(parts[2]):
                        await DoRequest(c, items, parts, user.Username, fr).ConfigureAwait(false);
                        break;
                    default:
                        // Information-only rows open to nothing.
                        break;
                }
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogWarning(ex, "HolyArrs channel folder {Folder} failed", id);
            items.Add(Info("err", fr ? "HolyArrs ne répond pas. Réessayez plus tard." : "HolyArrs didn't answer. Try again later."));
        }

        // Information rows get ids unique to their folder, so two folders never share one.
        foreach (var it in items.Where(x => x.Id.StartsWith("i|", StringComparison.Ordinal)))
        {
            it.Id = "i|" + id + "|" + it.Id[2..];
        }

        // Newest first is our order, for apps that sort by date added.
        var now = DateTime.UtcNow;
        for (var i = 0; i < items.Count; i++)
        {
            items[i].DateCreated = now.AddSeconds(-i);
        }

        var start = Math.Max(0, query.StartIndex ?? 0);
        var page = items.Skip(start).Take(query.Limit is > 0 ? query.Limit.Value : int.MaxValue).ToList();
        return new ChannelItemResult { Items = page, TotalRecordCount = items.Count };
    }

    private static void Root(List<ChannelItemInfo> items, bool fr)
    {
        items.Add(Folder("downloads", fr ? "Mes téléchargements" : "My downloads", fr ? "Ce qui se télécharge maintenant pour vos demandes, avec la vitesse et le temps restant." : "What is downloading now for your requests, with speed and time left."));
        items.Add(Folder("requests", fr ? "Mes demandes" : "My requests", fr ? "Tout ce que vous avez demandé et où ça en est." : "Everything you requested and where it is."));
        items.Add(Folder("d|trending|-", fr ? "Tendances" : "Trending now", null));
        items.Add(Folder("d|popular|movie", fr ? "Films populaires" : "Popular movies", null));
        items.Add(Folder("d|popular|show", fr ? "Séries populaires" : "Popular shows", null));
        items.Add(Folder("d|upcoming|-", fr ? "Bientôt" : "Coming soon", null));
    }

    private async Task Downloads(HolyArrsRequestsController c, List<ChannelItemInfo> items, bool fr)
    {
        var d = Value(await c.Activity("mine").ConfigureAwait(false));
        foreach (var x in (d?["downloads"] as JsonArray) ?? new JsonArray())
        {
            if (x is null)
            {
                continue;
            }

            var name = NameYear(Str(x["title"]), Int(x["year"]));
            var phase = Str(x["phase"]);
            var pct = (int)Math.Round((x["progress"]?.GetValue<double>() ?? 0) * 100);
            var line = phase == "downloading"
                ? (fr ? "Téléchargement " : "Downloading ") + pct + " %" + Join(Speed(Long(x["speed"])), Eta(Long(x["etaSeconds"]), fr))
                : phase is "importing" or "waiting_to_import" ? (fr ? "Ajout à la bibliothèque" : "Adding to library")
                : Str(x["label"]) ?? (fr ? "En cours" : "In progress");
            var item = Info("dl|" + Str(x["id"]), name + " — " + line, Str(x["poster"]));
            item.Overview = line + (Str(x["covers"]) is { } covers ? "\n" + covers : string.Empty) + (Str(x["text"]) is { } t ? "\n" + t : string.Empty);
            items.Add(item);
        }

        if (items.Count == 0)
        {
            items.Add(Info("none", fr ? "Rien ne se télécharge en ce moment." : "Nothing is downloading right now."));
        }

        foreach (var x in ((d?["recent"] as JsonArray) ?? new JsonArray()).Take(10))
        {
            if (x is null)
            {
                continue;
            }

            var ok = Str(x["phase"]) is not ("failed" or "import_refused");
            items.Add(Info("rc|" + Str(x["id"]), NameYear(Str(x["title"]), Int(x["year"])) + " — " + (ok ? (fr ? "terminé" : "finished") : (fr ? "échec" : "failed")), Str(x["poster"])));
        }
    }

    private async Task Requests(HolyArrsRequestsController c, List<ChannelItemInfo> items, bool fr)
    {
        var d = Value(await c.Activity("mine").ConfigureAwait(false));
        foreach (var r in ((d?["requests"] as JsonArray) ?? new JsonArray()).Take(60))
        {
            if (r is null)
            {
                continue;
            }

            var kind = Str(r["kind"]);
            var tmdb = Str(r["tmdbId"]);
            var status = RequestStatus(r, fr);
            var name = NameYear(Str(r["name"]), Int(r["year"])) + " — " + status;
            var item = IsKind(kind) && IsDigits(tmdb)
                ? Folder("t|" + kind + "|" + tmdb, name, null, Str(r["poster"]))
                : Info("rq|" + Str(r["id"]), name, Str(r["poster"]));
            item.Overview = status + (Str(r["seasons"]) is { Length: > 0 } s ? "\n" + s : string.Empty) + (Str(r["reason"]) is { Length: > 0 } why ? "\n" + why : string.Empty);
            items.Add(item);
        }

        if (items.Count == 0)
        {
            items.Add(Info("none", fr ? "Vous n'avez encore rien demandé. Ouvrez Tendances ou Films populaires pour commencer." : "You haven't requested anything yet. Open Trending now or Popular movies to start."));
        }
    }

    private async Task DiscoverRow(HolyArrsRequestsController c, List<ChannelItemInfo> items, string row, string? kind, bool fr)
    {
        if (row is not ("trending" or "popular" or "upcoming") || (kind is not null && !IsKind(kind)))
        {
            return;
        }

        var d = Value(await c.Discover(row, kind).ConfigureAwait(false));
        foreach (var r in (d?["results"] as JsonArray) ?? new JsonArray())
        {
            var k = Str(r?["kind"]);
            var tmdb = Str(r?["tmdbId"]);
            if (!IsKind(k) || !IsDigits(tmdb))
            {
                continue;
            }

            var status = Str(r?["status"]);
            var name = NameYear(Str(r?["name"]), Int(r?["year"]));
            var tag = status == "available" ? (fr ? " ✓ Dans la bibliothèque" : " ✓ In library")
                : status == "requested" ? (fr ? " • Demandé" : " • Requested") : string.Empty;
            var item = Folder("t|" + k + "|" + tmdb, name + tag, Str(r?["overview"]), Str(r?["poster"]));
            item.ProductionYear = Int(r?["year"]);
            items.Add(item);
        }
    }

    private async Task TitleActions(HolyArrsRequestsController c, List<ChannelItemInfo> items, string kind, string tmdb, bool fr)
    {
        var t = Value(await c.Title(kind, tmdb).ConfigureAwait(false));
        var name = NameYear(Str(t?["name"]), Int(t?["year"]));
        var poster = Str(t?["poster"]);
        var status = Str(t?["status"]);
        var overview = Str(t?["overview"]);
        var qualities = await Qualities(c, kind).ConfigureAwait(false);

        if (status == "available" && kind == "movie")
        {
            items.Add(Info("have", fr ? "✓ " + name + " est déjà dans votre bibliothèque" : "✓ " + name + " is already in your library", poster));
            return;
        }

        if (status == "blocked")
        {
            items.Add(Info("blocked", fr ? "HolyArrs ne prend pas ce titre." : "HolyArrs won't add this title.", poster));
            return;
        }

        if (status == "requested")
        {
            items.Add(Info("req", fr ? "• Déjà demandé. Suivez-le dans Mes demandes." : "• Already requested. Follow it in My requests.", poster));
            if (kind == "movie")
            {
                return;
            }
        }

        if (kind == "movie")
        {
            foreach (var (qid, qlabel) in qualities)
            {
                var label = (fr ? "▶ Demander ce film" : "▶ Request this movie") + QualitySuffix(qlabel, qualities.Count);
                items.Add(Folder("a|movie|" + tmdb + "|all|" + qid, label, Join2(name, overview), poster));
            }

            return;
        }

        if (status == "available")
        {
            items.Add(Info("have", fr ? "✓ Déjà dans votre bibliothèque. Choisissez des saisons pour ce qui manque." : "✓ Already in your library. Pick seasons for anything missing.", poster));
        }

        foreach (var (qid, qlabel) in status == "available" ? new List<(string Id, string Label)>() : qualities)
        {
            var q = QualitySuffix(qlabel, qualities.Count);
            items.Add(Folder("a|show|" + tmdb + "|all|" + qid, (fr ? "▶ Demander toute la série" : "▶ Request the whole show") + q, Join2(name, overview), poster));
        }

        items.Add(Folder("s|" + (qualities.Count > 0 ? qualities[0].Id : "-") + "|" + tmdb, fr ? "▶ Choisir des saisons…" : "▶ Pick seasons…", fr ? "Une saison à la fois, avec ce qui est déjà là." : "One season at a time, with what is already here.", poster));
        items.Add(Folder("a|show|" + tmdb + "|new|" + (qualities.Count > 0 ? qualities[0].Id : string.Empty), fr ? "▶ Seulement les nouveaux épisodes" : "▶ Only new episodes from now on", null, poster));
    }

    private async Task Seasons(HolyArrsRequestsController c, List<ChannelItemInfo> items, string tmdb, string? quality, bool fr)
    {
        var s = Value(await c.Show(tmdb).ConfigureAwait(false));
        var poster = Str(s?["poster"]);
        foreach (var season in (s?["seasons"] as JsonArray) ?? new JsonArray())
        {
            var n = Int(season?["number"]);
            if (n is null)
            {
                continue;
            }

            var st = Str(season?["state"]);
            var label = (n == 0 ? (fr ? "Saison 0 · épisodes spéciaux" : "Season 0 · specials") : (fr ? "Saison " : "Season ") + n)
                + (Int(season?["episodes"]) is { } eps ? " (" + eps + (fr ? " épisodes)" : " episodes)") : string.Empty);
            if (st == "have")
            {
                items.Add(Info("sh|" + n, label + (fr ? " — ✓ dans la bibliothèque" : " — ✓ in library"), poster));
            }
            else if (st == "requested")
            {
                items.Add(Info("sr|" + n, label + (fr ? " — • demandée" : " — • requested"), poster));
            }
            else
            {
                var tag = st == "partial" ? (fr ? " — en partie là · demander le reste" : " — partly here · request the rest") : (fr ? " — demander" : " — request");
                items.Add(Folder("a|show|" + tmdb + "|s" + n + "|" + (quality ?? string.Empty), "▶ " + label + tag, null, poster));
            }
        }

        if (items.Count == 0)
        {
            items.Add(Folder("a|show|" + tmdb + "|all|" + (quality ?? string.Empty), fr ? "▶ Pas encore de liste de saisons. Demander toute la série" : "▶ No season list yet. Request the whole show", null, poster));
        }
    }

    private async Task DoRequest(HolyArrsRequestsController c, List<ChannelItemInfo> items, string[] parts, string userName, bool fr)
    {
        var kind = parts[1];
        var tmdb = parts[2];
        var what = parts[3];
        var body = new HolyArrsRequestsController.AskBody { Kind = kind, TmdbId = tmdb, Quality = parts[4].Length == 0 ? null : parts[4] };
        if (kind == "show")
        {
            if (what == "new")
            {
                body.FutureOnly = true;
            }
            else if (what.StartsWith('s') && int.TryParse(what.AsSpan(1), NumberStyles.None, CultureInfo.InvariantCulture, out var n))
            {
                body.Seasons = new[] { n };
            }
        }

        var t = Value(await c.Title(kind, tmdb).ConfigureAwait(false));
        body.Name = Str(t?["name"]);
        body.Poster = Str(t?["poster"]);
        var name = NameYear(body.Name, Int(t?["year"]));

        var result = await c.Ask(body).ConfigureAwait(false);
        var (status, value) = Unpack(result);
        _logger.LogInformation("{User} requested {Name} tmdb:{Id} ({What}) from the HolyArrs channel: {Status}", userName, body.Name, tmdb, what, status);
        if (status is >= 200 and < 300)
        {
            var held = Str(value?["state"]) is { } st && st.Contains("approval", StringComparison.OrdinalIgnoreCase);
            items.Add(Info("ok", held
                ? (fr ? "✓ Envoyé à un admin pour validation : " : "✓ Sent to an admin for approval: ") + name
                : (fr ? "✓ Demandé : " : "✓ Requested: ") + name, body.Poster));
            items.Add(Info("ok2", fr ? "Vous recevrez une notification quand ce sera prêt. Suivez-le dans Mes téléchargements." : "You'll get a notice when it's ready. Follow it in My downloads.", body.Poster));
        }
        else
        {
            var error = Str(value?["error"]) ?? (fr ? "HolyArrs a refusé la demande." : "HolyArrs refused the request.");
            items.Add(Info("no", (fr ? "✗ Pas demandé : " : "✗ Not requested: ") + error, body.Poster));
        }
    }

    private static async Task<List<(string Id, string Label)>> Qualities(HolyArrsRequestsController c, string kind)
    {
        var o = Value(await c.Options(kind).ConfigureAwait(false));
        var list = new List<(string, string)>();
        foreach (var q in (o?["qualities"] as JsonArray) ?? new JsonArray())
        {
            if (Str(q?["id"]) is { } id)
            {
                list.Add((id, Str(q?["label"]) ?? id));
            }
        }

        return list.Count > 0 ? list : new List<(string, string)> { (string.Empty, string.Empty) };
    }

    private static string QualitySuffix(string label, int count) => count > 1 && label.Length > 0 ? " · " + label : string.Empty;

    private static string RequestStatus(JsonNode r, bool fr)
    {
        var state = Str(r["state"]);
        if (state == "available")
        {
            return fr ? "✓ Prêt à regarder" : "✓ Ready to watch";
        }

        if (state == "turned_down")
        {
            return fr ? "Refusé" : "Turned down";
        }

        if (state is "asked" or "held")
        {
            return fr ? "En attente de validation" : "Waiting for approval";
        }

        if (r["download"] is JsonObject dl)
        {
            var p = Str(dl["phase"]);
            var pct = (int)Math.Round((dl["progress"]?.GetValue<double>() ?? 0) * 100);
            return p == "downloading" ? (fr ? "Téléchargement " : "Downloading ") + pct + " %"
                : p is "importing" or "waiting_to_import" ? (fr ? "Ajout à la bibliothèque" : "Adding to library")
                : Str(dl["label"]) ?? (fr ? "Téléchargement" : "Downloading");
        }

        return state == "approved" ? (fr ? "Validé · recherche d'une version" : "Approved · looking for a release") : Str(r["stateLabel"]) ?? state ?? string.Empty;
    }

    // Same language rules as the web pages, decided on the server: the plugin setting,
    // else a French audio preference, else the French HolyArrs.
    private static bool IsFrench(Jellyfin.Database.Implementations.Entities.User? user)
    {
        var cfg = Plugin.Instance!.Configuration;
        if (cfg.Language is "fr" or "en")
        {
            return cfg.Language == "fr";
        }

        if (user is null)
        {
            return false;
        }

        var audio = user.AudioLanguagePreference ?? string.Empty;
        if (audio.StartsWith("fr", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        var target = HolyArrsRequestsController.TargetFor(user.Username);
        return target.Key == "second" && (cfg.SecondName ?? string.Empty).Trim().StartsWith("fr", StringComparison.OrdinalIgnoreCase);
    }

    // The web endpoints, called as this person.
    private HolyArrsRequestsController Controller(Jellyfin.Database.Implementations.Entities.User user)
    {
        var claims = new List<Claim> { new("Jellyfin-UserId", user.Id.ToString()) };
        if (user.HasPermission(PermissionKind.IsAdministrator))
        {
            claims.Add(new Claim(ClaimTypes.Role, "Administrator"));
        }

        var c = new HolyArrsRequestsController(_libraryManager, _userManager, _loggerFactory.CreateLogger<HolyArrsRequestsController>());
        c.ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(claims, "HolyArrsChannel")), RequestServices = _services } };
        return c;
    }

    private static (int Status, JsonNode? Value) Unpack(ActionResult result) => result switch
    {
        ObjectResult o => (o.StatusCode ?? 200, o.Value is null ? null : JsonSerializer.SerializeToNode(o.Value, o.Value.GetType(), Json)),
        StatusCodeResult s => (s.StatusCode, null),
        _ => (500, null)
    };

    private static JsonNode? Value(ActionResult result)
    {
        var (status, value) = Unpack(result);
        return status is >= 200 and < 300 ? value : null;
    }

    private static ChannelItemInfo Folder(string id, string name, string? overview, string? image = null) => new()
    {
        Id = id,
        Name = name,
        Overview = overview,
        ImageUrl = image,
        Type = ChannelItemType.Folder,
        FolderType = ChannelFolderType.Container
    };

    // A row that only informs: a folder that opens to nothing, since every app can show folders.
    private static ChannelItemInfo Info(string id, string name, string? image = null) => Folder("i|" + id, name, null, image);

    private static bool IsKind(string? k) => k is "movie" or "show";

    private static bool IsDigits(string? s) => !string.IsNullOrEmpty(s) && s.Length <= 10 && s.All(char.IsAsciiDigit);

    private static string NameYear(string? name, int? year)
    {
        name = string.IsNullOrWhiteSpace(name) ? "?" : name;
        return year is not null && !name.Contains("(" + year + ")", StringComparison.Ordinal) ? name + " (" + year + ")" : name;
    }

    private static string Join(params string?[] parts) => string.Concat(parts.Where(p => !string.IsNullOrEmpty(p)).Select(p => " · " + p));

    private static string? Join2(string a, string? b) => string.IsNullOrWhiteSpace(b) ? a : a + "\n" + b;

    private static string? Speed(long? b) => b is null or <= 0 ? null
        : b >= 1048576 ? (b.Value / 1048576d).ToString(b >= 10485760 ? "0" : "0.0", CultureInfo.InvariantCulture) + " MB/s"
        : Math.Max(1, b.Value / 1024) + " KB/s";

    private static string? Eta(long? s, bool fr)
    {
        if (s is null or <= 0)
        {
            return null;
        }

        var m = (long)Math.Round(s.Value / 60d);
        var left = fr ? " restantes" : " left";
        return s < 60 ? (fr ? "moins d'une minute" : "under a minute left")
            : m < 60 ? m + " min" + left
            : m / 60 + " h " + (m % 60).ToString("00", CultureInfo.InvariantCulture) + left;
    }

    private static string? Str(JsonNode? n) => n is JsonValue v ? (v.TryGetValue<string>(out var s) ? s : v.ToString()) : null;

    private static int? Int(JsonNode? n) => n is JsonValue v && v.TryGetValue<int>(out var i) ? i : int.TryParse(Str(n), NumberStyles.Integer, CultureInfo.InvariantCulture, out var j) ? j : null;

    private static long? Long(JsonNode? n) => n is JsonValue v && v.TryGetValue<long>(out var l) ? l : null;
}
