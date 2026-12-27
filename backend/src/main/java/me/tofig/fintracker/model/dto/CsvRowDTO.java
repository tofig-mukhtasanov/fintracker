package me.tofig.fintracker.model.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.stream.Collectors;
import me.tofig.fintracker.model.Category;
import me.tofig.fintracker.model.Tag;
import me.tofig.fintracker.model.Transaction;
import me.tofig.fintracker.model.TransactionType;
import me.tofig.fintracker.model.dto.validation.Amount;
import me.tofig.fintracker.model.dto.validation.CategoryName;
import me.tofig.fintracker.model.dto.validation.Memo;
import me.tofig.fintracker.model.dto.validation.Payee;
import me.tofig.fintracker.model.dto.validation.TagName;

public record CsvRowDTO(
    LocalDate date,
    @Payee String payee,
    TransactionType type,
    @CategoryName String category,
    @Amount BigDecimal amount,
    List<@TagName String> tags,
    @Memo String memo) {

  public Transaction toTransaction() {
    return Transaction.builder()
        .date(date)
        .payee(payee)
        .type(type)
        .category(category.isEmpty() ? null : Category.named(category))
        .amount(amount)
        .tags(tags.stream().map(Tag::new).collect(Collectors.toCollection(LinkedHashSet::new)))
        .memo(memo)
        .build();
  }
}
