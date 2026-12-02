using System.Text.Json;
using System.Text.Json.Nodes;

namespace Docdesign5.Models;

internal sealed class HostRequest
{
    public string Id { get; set; } = "";
    public string Method { get; set; } = "";
    public JsonNode? Args { get; set; }
}

internal sealed class HostResponse
{
    public string Id { get; set; } = "";
    public bool Ok { get; set; }
    public object? Result { get; set; }
    public string? Error { get; set; }
}

internal static class JsonDefaults
{
    internal static readonly JsonSerializerOptions Options = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = false,
        PropertyNameCaseInsensitive = true
    };
}
