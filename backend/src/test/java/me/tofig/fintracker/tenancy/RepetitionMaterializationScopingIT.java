package me.tofig.fintracker.tenancy;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;
import me.tofig.fintracker.AbstractPostgresIT;
import me.tofig.fintracker.model.Account;
import me.tofig.fintracker.model.RecurringTemplate;
import me.tofig.fintracker.model.Repetition;
import me.tofig.fintracker.model.TransactionFilter;
import me.tofig.fintracker.model.TransactionType;
import me.tofig.fintracker.model.User;
import me.tofig.fintracker.model.repetition.end.RepetitionEndNever;
import me.tofig.fintracker.model.repetition.frequency.RepetitionFrequencyMonths;
import me.tofig.fintracker.repository.RepetitionQueries;
import me.tofig.fintracker.repository.UserRepository;
import me.tofig.fintracker.service.RepetitionService;
import me.tofig.fintracker.service.TransactionService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class RepetitionMaterializationScopingIT extends AbstractPostgresIT {

  @Autowired private UserRepository userRepository;
  @Autowired private RepetitionQueries repetitionQueries;
  @Autowired private TransactionService transactionService;
  @Autowired private RepetitionService repetitionService;

  private static Repetition monthly(String who) {
    Repetition repetition =
        new Repetition(
            LocalDate.now().minusMonths(3),
            new RepetitionFrequencyMonths(1),
            new RepetitionEndNever());
    repetition.setTemplate(
        RecurringTemplate.builder()
            .payee("rent-" + who)
            .type(TransactionType.EXPENSE)
            .amount(new BigDecimal("800.00"))
            .memo("")
            .build());
    return repetition;
  }

  private Account accountOf(String who) {
    return userRepository
        .save(new User("scope-" + who, "kc-scope-" + who))
        .getAccounts()
        .getFirst();
  }

  @Test
  void addingARepetitionMaterializesOnlyThatRepetition() {
    Account bob = accountOf("bob-add");
    Repetition bobs = monthly("bob-add");
    bobs.setAccountId(bob.getId());
    repetitionQueries.insert(bobs, Map.of());
    Account alice = accountOf("alice-add");

    repetitionService.add(alice, monthly("alice-add"));

    assertThat(transactionService.list(bob, TransactionFilter.NONE)).isEmpty();
    assertThat(transactionService.list(alice, TransactionFilter.NONE))
        .hasSize(4)
        .allSatisfy(t -> assertThat(t.getPayee()).isEqualTo("rent-alice-add"));
  }
}
