package me.tofig.fintracker.model;

import me.tofig.fintracker.model.dto.BankSkippedRowDTO;

public record SkippedRow(int line, String reason) {

  public BankSkippedRowDTO toDTO() {
    return new BankSkippedRowDTO(line, reason);
  }
}
