using System.Reflection;
using System.Text.RegularExpressions;
using Jellyfin.Plugin.HolyArrsRequests.Api;

var plugin = Assembly.LoadFrom(Path.GetFullPath(args[0]));
var prefix = plugin.GetName().Name + ".Web.";
var scripts = plugin.GetManifestResourceNames().Where(n => n.EndsWith(".js", StringComparison.Ordinal)).ToHashSet();
string ReadScript(string file)
{
    if (!scripts.Remove(prefix + file))
    {
        throw new InvalidOperationException($"Missing or repeated module {file}");
    }

    using var reader = new StreamReader(plugin.GetManifestResourceStream(prefix + file)!);
    return reader.ReadToEnd();
}

var bundle = Regex.Replace(ReadScript("holyarrs-requests.js"), @"/\* include ([a-z-]+\.js) \*/",
    match => ReadScript(match.Groups[1].Value));
if (scripts.Count != 0 || bundle.Contains("/* include ") || !bundle.Contains("function showSeasons("))
{
    throw new InvalidOperationException("Client scripts do not match the entry point.");
}

using (var decision = PendingAction.Start("held:1"))
{
    if (!decision.Acquired) throw new Exception("Initial decision failed.");
    Parallel.For(0, 100, i =>
    {
        using var competing = PendingAction.Start("held:1");
        using var other = PendingAction.Start($"held:other-{i}");
        if (competing.Acquired || !other.Acquired) throw new Exception("Incorrect request isolation.");
    });
}

using var retry = PendingAction.Start("held:1");
if (!retry.Acquired) throw new Exception("Request lock was not released.");
Console.WriteLine("Embedded client and request isolation checks passed.");
