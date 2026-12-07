namespace Zhadina.Api.Data;

// Something the user owns that isn't money in an account, such as a car or a house.
public class Asset
{
    public const int NameMaxLength = 100;
    public const int TypeMaxLength = 30;

    // Must stay in step with the numeric(14,2) column configured in AppDbContext.
    public const decimal MaxValue = 999_999_999_999.99m;

    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public required string Name { get; set; }
    public AssetType Type { get; set; }

    // What it's worth today, in full. A loan against it is an account, so it counts as debt there.
    public decimal Value { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
