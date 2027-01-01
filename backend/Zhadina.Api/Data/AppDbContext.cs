using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace Zhadina.Api.Data;

// IdentityUserContext (not IdentityDbContext) skips the roles tables; there are no roles yet.
public class AppDbContext(DbContextOptions<AppDbContext> options)
    : IdentityUserContext<AppUser, Guid>(options), IDataProtectionKeyContext
{
    public DbSet<Account> Accounts => Set<Account>();
    public DbSet<AccountDisplayOrder> AccountDisplayOrders => Set<AccountDisplayOrder>();
    public DbSet<UserSettings> UserSettings => Set<UserSettings>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Transaction> Transactions => Set<Transaction>();
    public DbSet<Asset> Assets => Set<Asset>();

    // The keys that encrypt session cookies. Shared here because Replit runs several short-lived instances.
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<Account>(account =>
        {
            account.Property(a => a.Name).HasMaxLength(Account.NameMaxLength);
            account.Property(a => a.Type).HasConversion<string>().HasMaxLength(Account.TypeMaxLength);
            account.Property(a => a.Balance).HasPrecision(14, 2);
            account.Property(a => a.Purpose).HasConversion<string>().HasMaxLength(Account.PurposeMaxLength);
            account.HasOne<AppUser>().WithMany().HasForeignKey(a => a.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<AccountDisplayOrder>(order =>
        {
            order.HasKey(o => o.UserId);
            order.HasOne<AppUser>().WithOne().HasForeignKey<AccountDisplayOrder>(o => o.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<Asset>(asset =>
        {
            asset.Property(a => a.Name).HasMaxLength(Asset.NameMaxLength);
            asset.Property(a => a.Type).HasConversion<string>().HasMaxLength(Asset.TypeMaxLength);
            asset.Property(a => a.Value).HasPrecision(14, 2);
            asset.HasOne<AppUser>().WithMany().HasForeignKey(a => a.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<UserSettings>(settings =>
        {
            // The user id is the key, so the database itself allows only one settings row per user.
            settings.HasKey(s => s.UserId);
            settings.Property(s => s.PriorEarnings).HasPrecision(14, 2);
            settings.HasOne<AppUser>().WithOne().HasForeignKey<UserSettings>(s => s.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<Category>(category =>
        {
            category.Property(c => c.Kind).HasConversion<string>().HasMaxLength(Transaction.KindMaxLength);
            category.Property(c => c.Name).HasMaxLength(Category.NameMaxLength);
            category.HasOne<AppUser>().WithMany().HasForeignKey(c => c.UserId).OnDelete(DeleteBehavior.Cascade);
            category.ToTable(table => table.HasCheckConstraint("CK_Categories_NotTransfer",
                """ "Kind" IN ('Expense', 'Income') """));
            // UserCategories creates the unique index on (UserId, Kind, lower(Name)).
        });

        builder.Entity<Transaction>(transaction =>
        {
            // The API checks all of these first and answers with field errors. These only stop a broken row
            // from reaching the table, because a wrong row would quietly put balances wrong.
            transaction.ToTable(table =>
            {
                table.HasCheckConstraint("CK_Transactions_AmountPositive", """
                    "Amount" > 0
                    """);
                table.HasCheckConstraint("CK_Transactions_ToAccountOnlyOnTransfers", """
                    ("Kind" = 'Transfer') = ("ToAccountId" IS NOT NULL)
                    """);
                table.HasCheckConstraint("CK_Transactions_TransferBetweenTwoAccounts", """
                    "ToAccountId" <> "AccountId"
                    """);
                table.HasCheckConstraint("CK_Transactions_NoCategoryOnTransfers", """
                    "Kind" <> 'Transfer' OR "CategoryId" IS NULL
                    """);
            });
            transaction.Property(t => t.Kind).HasConversion<string>().HasMaxLength(Transaction.KindMaxLength);
            transaction.HasOne<Category>().WithMany().HasForeignKey(t => t.CategoryId).OnDelete(DeleteBehavior.SetNull);
            transaction.Property(t => t.Amount).HasPrecision(14, 2);
            transaction.Property(t => t.Description).HasMaxLength(Transaction.DescriptionMaxLength);
            transaction.HasOne<AppUser>().WithMany().HasForeignKey(t => t.UserId).OnDelete(DeleteBehavior.Cascade);
            // Deleting an account deletes its transactions, transfers to or from it included.
            transaction.HasOne<Account>().WithMany().HasForeignKey(t => t.AccountId).OnDelete(DeleteBehavior.Cascade);
            transaction.HasOne<Account>().WithMany().HasForeignKey(t => t.ToAccountId).OnDelete(DeleteBehavior.Cascade);
            // The history: one user's transactions, newest first.
            transaction.HasIndex(t => new { t.UserId, t.Date, t.CreatedAt }).IsDescending(false, true, true);
        });
    }
}
