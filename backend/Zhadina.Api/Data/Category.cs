namespace Zhadina.Api.Data;

public class Category
{
    public const int NameMaxLength = 30;
    public const int MaxPerUser = 100;

    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public TransactionKind Kind { get; set; }
    public required string Name { get; set; }

    public static IEnumerable<Category> Defaults(Guid userId)
    {
        string[] expenses = [
            "Groceries", "Dining", "Housing", "Utilities", "Transport", "Health", "Shopping",
            "Entertainment", "Subscriptions", "Travel", "Education", "Gifts", "Fees", "Other"
        ];
        string[] income = ["Salary", "Business", "Interest", "Investment income", "Gifts", "Refunds", "Other"];
        foreach (var name in expenses)
            yield return new Category { UserId = userId, Kind = TransactionKind.Expense, Name = name };
        foreach (var name in income)
            yield return new Category { UserId = userId, Kind = TransactionKind.Income, Name = name };
    }
}
