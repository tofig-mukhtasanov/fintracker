package me.tofig.fintracker.model.dto;

public record BankImportResultDTO(
    int imported, int duplicates, int zero, int categorised, int skipped) {}
