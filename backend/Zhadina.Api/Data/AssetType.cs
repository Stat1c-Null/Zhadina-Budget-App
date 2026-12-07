using System.Text.Json.Serialization;

namespace Zhadina.Api.Data;

// Stored and sent as the member name, so renaming a member needs a data migration and a frontend change.
[JsonConverter(typeof(JsonStringEnumConverter<AssetType>))]
public enum AssetType
{
    Vehicle,
    RealEstate,
    Electronics,
    Furniture,
    Jewelry,
    Collectibles,
    Other,
}
