package me.tofig.fintracker.model;

import me.tofig.fintracker.model.dto.PayeeDTO;

public record Payee(String name, TransactionType type, Long categoryId) {

  public PayeeDTO toDTO() {
    return new PayeeDTO(name, type, categoryId);
  }
}
