using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Zhadina.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class UserCategories : Migration
    {
        private const string Defaults = """
            (VALUES
                ('Expense', 'Groceries'), ('Expense', 'Dining'), ('Expense', 'Housing'), ('Expense', 'Utilities'),
                ('Expense', 'Transport'), ('Expense', 'Health'), ('Expense', 'Shopping'), ('Expense', 'Entertainment'),
                ('Expense', 'Subscriptions'), ('Expense', 'Travel'), ('Expense', 'Education'), ('Expense', 'Gifts'),
                ('Expense', 'Fees'), ('Expense', 'Other'), ('Income', 'Salary'), ('Income', 'Business'),
                ('Income', 'Interest'), ('Income', 'Investment income'), ('Income', 'Gifts'), ('Income', 'Refunds'),
                ('Income', 'Other')
            ) AS defaults(kind, name)
            """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Transactions_NoCategoryOnTransfers",
                table: "Transactions");

            migrationBuilder.AddColumn<bool>(
                name: "IncludeCashInSavings",
                table: "UserSettings",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<Guid>(
                name: "CategoryId",
                table: "Transactions",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "Categories",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    Name = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Categories", x => x.Id);
                    table.CheckConstraint("CK_Categories_NotTransfer", " \"Kind\" IN ('Expense', 'Income') ");
                    table.ForeignKey(
                        name: "FK_Categories_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.Sql($"""
                CREATE UNIQUE INDEX "IX_Categories_UserId_Kind_Name" ON "Categories" ("UserId", "Kind", lower("Name"));

                INSERT INTO "Categories" ("Id", "UserId", "Kind", "Name")
                SELECT gen_random_uuid(), u."Id", defaults.kind, defaults.name
                FROM "AspNetUsers" u CROSS JOIN {Defaults};

                UPDATE "Transactions" t SET "CategoryId" = c."Id"
                FROM "Categories" c
                WHERE c."UserId" = t."UserId" AND c."Kind" = t."Kind"
                  AND c."Name" = CASE t."Category" WHEN 'InvestmentIncome' THEN 'Investment income' ELSE t."Category" END;

                DO $$
                BEGIN
                    IF EXISTS (SELECT FROM "Transactions" WHERE "Category" IS NOT NULL AND "CategoryId" IS NULL) THEN
                        RAISE EXCEPTION 'Cannot migrate an unknown transaction category';
                    END IF;
                END $$;
                """);

            migrationBuilder.DropColumn(
                name: "Category",
                table: "Transactions");

            migrationBuilder.CreateIndex(
                name: "IX_Transactions_CategoryId",
                table: "Transactions",
                column: "CategoryId");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Transactions_NoCategoryOnTransfers",
                table: "Transactions",
                sql: "\"Kind\" <> 'Transfer' OR \"CategoryId\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Categories_UserId",
                table: "Categories",
                column: "UserId");

            migrationBuilder.AddForeignKey(
                name: "FK_Transactions_Categories_CategoryId",
                table: "Transactions",
                column: "CategoryId",
                principalTable: "Categories",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Transactions_Categories_CategoryId",
                table: "Transactions");

            migrationBuilder.DropIndex(
                name: "IX_Transactions_CategoryId",
                table: "Transactions");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Transactions_NoCategoryOnTransfers",
                table: "Transactions");

            migrationBuilder.DropColumn(
                name: "IncludeCashInSavings",
                table: "UserSettings");

            migrationBuilder.AddColumn<string>(
                name: "Category",
                table: "Transactions",
                type: "character varying(30)",
                maxLength: 30,
                nullable: true);

            // The previous enum can only represent names in the original list.
            migrationBuilder.Sql($"""
                UPDATE "Transactions" t
                SET "Category" = CASE c."Name" WHEN 'Investment income' THEN 'InvestmentIncome' ELSE c."Name" END
                FROM "Categories" c JOIN {Defaults} ON defaults.kind = c."Kind" AND defaults.name = c."Name"
                WHERE c."Id" = t."CategoryId";
                """);

            migrationBuilder.DropTable(
                name: "Categories");

            migrationBuilder.DropColumn(
                name: "CategoryId",
                table: "Transactions");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Transactions_NoCategoryOnTransfers",
                table: "Transactions",
                sql: "\"Kind\" <> 'Transfer' OR \"Category\" IS NULL");
        }
    }
}
