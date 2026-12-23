using Zhadina.Api.Data;

namespace Zhadina.Api.Features.Assets;

// Nullable so a missing JSON field reaches our validation instead of failing binding opaquely.
// Type is a string for the same reason: an unknown value should be a field error, not a binding failure.
public record AssetRequest(string? Name, string? Type, decimal? Value);

public record AssetResponse(Guid Id, string Name, AssetType Type, decimal Value);
