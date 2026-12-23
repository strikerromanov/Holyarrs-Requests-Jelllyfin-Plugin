using System.Collections.Concurrent;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Jellyfin.Data;
using Jellyfin.Database.Implementations.Enums;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.HolyArrsRequests.Api;

/// <summary>Notifications on each person's own phone, through a private ntfy topic only they (and this server) know.</summary>
public partial class HolyArrsRequestsController
{
    // No letters or digits that look alike: iPhone users type the topic by hand.
    private const string TopicLetters = "abcdefghjkmnpqrstuvwxyz23456789";
    private static readonly ConcurrentDictionary<string, DateTime> LastTest = new(StringComparer.OrdinalIgnoreCase);

    private static string PersonalPath => Path.Combine(Plugin.Instance!.DataFolderPath, "notify-people.json");

    /// <summary>The signed-in person's own notification settings.</summary>
    [HttpGet("Notify/Me")]
    public async Task<ActionResult> MyNotifications()
    {
        if (PersonalRefusal(out var id) is { } refused)
        {
            return refused;
        }

        var all = await ReadStore<List<PersonalNotify>>(PersonalPath).ConfigureAwait(false);
        return Ok(PersonalView(all.FirstOrDefault(p => p.UserId == id)));
    }

    /// <summary>Turn my notifications on or off, and choose which ones.</summary>
    [HttpPost("Notify/Me")]
    public async Task<ActionResult> SetMyNotifications([FromBody] PersonalBody body)
    {
        if (PersonalRefusal(out var id) is { } refused)
        {
            return refused;
        }

        if (body is null)
        {
            return BadRequest(new { error = "Bad request." });
        }

        var mine = await ChangePersonal(id, p =>
        {
            p.On = body.On;
            p.Requests = body.Requests;
            p.Watchlist = body.Watchlist;
            p.Problems = body.Problems;
            p.Leaving = body.Leaving;
            p.Admin = body.Admin;
            p.Language = body.Language == "fr" ? "fr" : "en";
            p.Address = Uri.TryCreate(body.Address, UriKind.Absolute, out var u) && u.Scheme == Uri.UriSchemeHttps && body.Address!.Length <= 200 ? body.Address.TrimEnd('/') : null;
        }).ConfigureAwait(false);
        return Ok(PersonalView(mine));
    }

    /// <summary>A new topic, for when someone else learned the old one. The old one gets nothing more.</summary>
    [HttpPost("Notify/Me/NewTopic")]
    public async Task<ActionResult> NewTopic()
    {
        if (PersonalRefusal(out var id) is { } refused)
        {
            return refused;
        }

        return Ok(PersonalView(await ChangePersonal(id, p => p.Topic = MakeTopic()).ConfigureAwait(false)));
    }

    /// <summary>Send me a test message.</summary>
    [HttpPost("Notify/Me/Test")]
    public async Task<ActionResult> TestMyNotifications()
    {
        if (PersonalRefusal(out var id) is { } refused)
        {
            return refused;
        }

        var mine = (await ReadStore<List<PersonalNotify>>(PersonalPath).ConfigureAwait(false)).FirstOrDefault(p => p.UserId == id);
        if (mine is not { On: true })
        {
            return BadRequest(new { error = "Turn notifications on first." });
        }

        // ntfy.sh allows a limited number of messages a day for the whole server.
        if (LastTest.TryGetValue(id, out var at) && DateTime.UtcNow - at < TimeSpan.FromSeconds(15))
        {
            return StatusCode(429, new { error = "Wait a few seconds before the next test." });
        }

        LastTest[id] = DateTime.UtcNow;
        var (_, ok, _) = await SendPersonal(mine, new Notice("test", "Test from Jellyfin", "It works. You'll hear about your requests here.", null, null, null, null), _logger).ConfigureAwait(false);
        return ok ? Ok(new { ok }) : StatusCode(502, new { error = "The ntfy server didn't take the message. Try again later." });
    }

    private ObjectResult? PersonalRefusal(out string id)
    {
        var user = CurrentUser();
        id = user?.Id.ToString("N") ?? string.Empty;
        if (user is null)
        {
            return StatusCode(401, new { error = "Sign in first." });
        }

        return PersonalServer() is null ? StatusCode(404, new { error = "An admin turned this off." }) : null;
    }

    /// <summary>The ntfy server for people's own notifications, or null when they are off.</summary>
    private static string? PersonalServer()
    {
        var cfg = Plugin.Instance!.Configuration;
        var server = string.IsNullOrWhiteSpace(cfg.PersonalNtfyServer) ? "https://ntfy.sh" : cfg.PersonalNtfyServer.Trim().TrimEnd('/');
        return cfg.PersonalNotifications && IsHttpUrl(server) ? server : null;
    }

    private static string MakeTopic()
    {
        // 12 of 31 characters: about 59 bits, far beyond guessing, and still short enough to type.
        string Part() => RandomNumberGenerator.GetString(TopicLetters, 4);
        return "jf-" + Part() + "-" + Part() + "-" + Part();
    }

    private static async Task<PersonalNotify> ChangePersonal(string id, Action<PersonalNotify> change)
    {
        PersonalNotify? mine = null;
        await UpdateStore<List<PersonalNotify>>(PersonalPath, all =>
        {
            mine = all.FirstOrDefault(p => p.UserId == id);
            if (mine is null)
            {
                mine = new PersonalNotify { UserId = id, Topic = MakeTopic() };
                all.Add(mine);
            }

            change(mine);
        }).ConfigureAwait(false);
        return mine!;
    }

    private object PersonalView(PersonalNotify? p)
    {
        var server = new Uri(PersonalServer()!);
        var isAdmin = User.IsInRole("Administrator");
        if (p is not { On: true })
        {
            return new { on = false, host = server.Authority, isAdmin, requests = p?.Requests ?? true, watchlist = p?.Watchlist ?? true, problems = p?.Problems ?? true, leaving = p?.Leaving ?? true, admin = p?.Admin ?? true };
        }

        // Android's ntfy app opens this and subscribes; iPhones need the topic typed in.
        var link = "ntfy://" + server.Authority + server.AbsolutePath.TrimEnd('/') + "/" + p.Topic + "?display=Jellyfin" + (server.Scheme == Uri.UriSchemeHttp ? "&secure=false" : string.Empty);
        var qr = QrCode.Svg(link);
        return new
        {
            on = true,
            host = server.Authority,
            server = PersonalServer(),
            ownServer = server.Host != "ntfy.sh",
            isAdmin,
            topic = p.Topic,
            link,
            qr = qr?.Path,
            qrSize = qr?.Size,
            requests = p.Requests,
            watchlist = p.Watchlist,
            problems = p.Problems,
            leaving = p.Leaving,
            admin = p.Admin
        };
    }

    // Sends a notice to the people it is about, on their own phones.
    private static async Task SendToPeople(Notice n, List<PersonalNotify> people, ILogger logger)
    {
        if (PersonalServer() is null)
        {
            return;
        }

        var ids = n.User?.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Select(UserNames.IdOf).ToList();
        foreach (var p in people.Where(p => p.On))
        {
            var user = Guid.TryParse(p.UserId, out var guid) ? UserNames.Users?.GetUserById(guid) : null;
            if (user is null || user.HasPermission(PermissionKind.IsDisabled))
            {
                continue;
            }

            var wanted = n.ForAdmins
                ? p.Admin && user.HasPermission(PermissionKind.IsAdministrator)
                : ids?.Contains(p.UserId) == true && n.Type switch { "watch_out" => p.Watchlist, "fixed" => p.Problems, "leaving" => p.Leaving, _ => p.Requests };
            if (wanted)
            {
                await SendPersonal(p, n, logger).ConfigureAwait(false);
            }
        }
    }

    private static async Task<(string Channel, bool Ok, string? Error)> SendPersonal(PersonalNotify p, Notice n, ILogger logger)
    {
        var cfg = Plugin.Instance!.Configuration;
        var server = PersonalServer()!;
        var (title, text) = p.Language == "fr" ? InFrench(n) : (n.Title, n.Text);
        var link = n.Type is "available" or "leaving" or "waiting" or "problem" or "fixed" or "test" && p.Address is not null ? p.Address + "/web/"
            : n.Kind is not null && n.TmdbId is not null ? "https://www.themoviedb.org/" + (n.Kind == "show" ? "tv" : "movie") + "/" + n.TmdbId : null;
        var body = NtfyBody(p.Topic, title, text, n, link);

        // The access token belongs to the admin's ntfy address: never hand it to a different server.
        var token = !string.IsNullOrWhiteSpace(cfg.NotifyNtfyToken) && Uri.TryCreate(cfg.NotifyNtfyUrl?.Replace("{user}", "x", StringComparison.Ordinal), UriKind.Absolute, out var shared)
            && Uri.TryCreate(server, UriKind.Absolute, out var own) && shared.GetLeftPart(UriPartial.Authority) == own.GetLeftPart(UriPartial.Authority) ? cfg.NotifyNtfyToken.Trim() : null;
        return await Post("Personal ntfy", server, body.ToJsonString(), token, logger).ConfigureAwait(false);
    }

    private static (string Title, string Text) InFrench(Notice n)
    {
        var cut = n.Title.IndexOf(": ", StringComparison.Ordinal);
        var name = cut > 0 ? n.Title[(cut + 2)..] : n.Title;
        var reason = n.Text.StartsWith("Reason: ", StringComparison.Ordinal) ? "Raison : " + n.Text[8..] : null;
        return n.Type switch
        {
            "available" => ("Prêt à regarder : " + name, name + " est dans Jellyfin."),
            "approved" => ("Validé : " + name, name + " sera bientôt téléchargé."),
            "turned_down" => ("Refusé : " + name, reason ?? "Un admin a refusé cette demande."),
            "watch_out" => ("Sorti : " + name, name + ", de votre liste, est sorti." + (n.Text.EndsWith("already requested.", StringComparison.Ordinal) ? " C'est déjà demandé." : " Demandez-le dans Jellyfin.")),
            "fixed" => ("Résolu : " + name, n.Text == "The problem you reported is fixed." ? "Le problème que vous avez signalé est réglé." : n.Text),
            "leaving" => ("Bientôt retiré : " + name, "Ce titre part le " + n.When?.ToLocalTime().ToString("d MMMM", new CultureInfo("fr-FR")) + ". Vous pouvez le garder sur sa page dans Jellyfin."),
            "waiting" => ("À valider : " + name, "Une demande attend votre validation dans l'onglet Demandes."),
            "problem" => ("Problème signalé : " + name, "Voir l'onglet Demandes."),
            "test" => ("Test de Jellyfin", "Ça marche. Vous recevrez ici des nouvelles de vos demandes."),
            _ => (n.Title, n.Text)
        };
    }

    public class PersonalBody
    {
        [JsonPropertyName("on")]
        public bool On { get; set; }

        [JsonPropertyName("requests")]
        public bool Requests { get; set; } = true;

        [JsonPropertyName("watchlist")]
        public bool Watchlist { get; set; } = true;

        [JsonPropertyName("problems")]
        public bool Problems { get; set; } = true;

        [JsonPropertyName("leaving")]
        public bool Leaving { get; set; } = true;

        [JsonPropertyName("admin")]
        public bool Admin { get; set; } = true;

        [JsonPropertyName("language")]
        public string? Language { get; set; }

        /// <summary>Where this person opens Jellyfin, for the link in a message. Only https addresses are kept.</summary>
        [JsonPropertyName("address")]
        public string? Address { get; set; }
    }

    public class PersonalNotify
    {
        public string UserId { get; set; } = string.Empty;

        public string Topic { get; set; } = string.Empty;

        public bool On { get; set; }

        public bool Requests { get; set; } = true;

        public bool Watchlist { get; set; } = true;

        public bool Problems { get; set; } = true;

        public bool Leaving { get; set; } = true;

        public bool Admin { get; set; } = true;

        public string Language { get; set; } = "en";

        public string? Address { get; set; }
    }
}
