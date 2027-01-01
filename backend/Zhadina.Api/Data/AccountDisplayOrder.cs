namespace Zhadina.Api.Data;

public class AccountDisplayOrder
{
    public Guid UserId { get; set; }
    public Guid[] AccountIds { get; set; } = [];
    public string[]? DashboardCardIds { get; set; }
}
