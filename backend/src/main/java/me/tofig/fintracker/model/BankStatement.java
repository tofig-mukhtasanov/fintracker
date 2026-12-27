package me.tofig.fintracker.model;

import java.util.List;

public record BankStatement(
    List<BankRow> rows, List<SkippedRow> skipped, String layout, BankMapping mapping) {}
