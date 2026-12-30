namespace Zhadina.Api.Data;

// One row per user, created the first time they save their settings.
public class UserSettings
{
    // Must stay in step with the numeric(14,2) column configured in AppDbContext.
    public const decimal MaxPriorEarnings = 999_999_999_999.99m;

    public Guid UserId { get; set; }
    public bool IncludeCashInSavings { get; set; }

    // How much money the user made before they started using the app. Null until they set it.
    public decimal? PriorEarnings { get; set; }
}
