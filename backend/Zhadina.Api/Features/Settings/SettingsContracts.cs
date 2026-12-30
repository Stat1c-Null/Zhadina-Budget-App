namespace Zhadina.Api.Features.Settings;

// PUT replaces every setting, with cash excluded by default.
public record SettingsRequest(decimal? PriorEarnings, bool IncludeCashInSavings);

public record SettingsResponse(decimal? PriorEarnings, bool IncludeCashInSavings);
